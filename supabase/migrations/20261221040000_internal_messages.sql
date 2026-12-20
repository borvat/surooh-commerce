-- Internal chat. A private conversation belongs to one pair in one
-- company. Identity, thread ownership and system entries are server-owned.
alter table public.chat_threads add column user_a uuid,add column user_b uuid,
 add column pinned_id uuid references public.chat_messages,add column system_topic text,
 add constraint private_participants check((user_a is null and user_b is null)
  or (kind='team' and user_a is not null and user_b is not null and user_a<user_b)),
 add unique(organization_id,user_a,user_b),add unique(organization_id,system_topic);
alter table public.chat_messages add column seq bigint generated always as identity,
 add column system_key text, add column order_reference text, add column source text,add column channel_id uuid,
 add unique (organization_id,system_key);
create index chat_message_feed on public.chat_messages(thread_id,seq desc);
create table public.chat_reads(
 organization_id uuid not null references public.organizations, user_id uuid not null,
 thread_id uuid not null references public.chat_threads, through_seq bigint not null,
 primary key(thread_id,user_id)
);
alter table public.chat_reads enable row level security;
revoke all on public.chat_reads from public,anon,authenticated;
grant select on public.chat_reads to authenticated;
revoke insert,update,delete on public.chat_messages,public.chat_threads from authenticated,anon;

create function public.may_read_thread(_org uuid,_thread uuid) returns boolean language sql stable security definer set search_path=public as $$
 select section_allowed(_org,'الدردشة') and exists(select from chat_threads t
   where t.id=_thread and t.organization_id=_org and (t.user_a is null or auth.uid() in (t.user_a,t.user_b))
    and (t.kind<>'notification' or section_allowed(_org,'الطلبات')))
$$;
revoke all on function public.may_read_thread(uuid,uuid) from public,anon;
grant execute on function public.may_read_thread(uuid,uuid) to authenticated;
create policy read_conversation on public.chat_threads as restrictive for select to authenticated using(may_read_thread(organization_id,id));
create policy read_message on public.chat_messages as restrictive for select to authenticated using(may_read_thread(organization_id,thread_id));
create policy own_read_marker on public.chat_reads for select to authenticated using(user_id=auth.uid() and may_read_thread(organization_id,thread_id));

create view public.chat_contacts with (security_barrier=true) as
 select m.organization_id,m.user_id,m.role,m.last_seen_at,coalesce(nullif(p.display_name,''),split_part(p.email,'@',1),m.staff_code) as name
 from organization_members m left join profiles p on p.id=m.user_id left join member_status s using(organization_id,user_id)
 left join section_permissions g on g.organization_id=m.organization_id and g.user_id=m.user_id and g.section='الدردشة'
 where section_allowed(m.organization_id,'الدردشة') and not coalesce(s.disabled,false) and (m.role='owner' or coalesce(g.allowed,true));
create view public.chat_inbox with(security_invoker=true) as
 select t.id,t.organization_id,t.title,t.kind,t.user_a,t.user_b,t.created_at,t.pinned_id,t.system_topic,
 last_row.body,last_row.created_at last_at,last_row.seq,
 (select count(*) from chat_messages m where m.thread_id=t.id and m.seq>coalesce(r.through_seq,0)
   and m.sender_id is distinct from auth.uid()) as unread
 from chat_threads t
 left join chat_reads r on r.thread_id=t.id and r.user_id=auth.uid()
 left join lateral(select m.body,m.created_at,m.seq from chat_messages m where m.thread_id=t.id order by m.seq desc limit 1) last_row on true;
revoke all on public.chat_inbox,public.chat_contacts from public,anon;
grant select on public.chat_inbox,public.chat_contacts to authenticated;

create function public.chat_action(_org uuid,_event text,_data jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare rid uuid:=(_data->>'request_id')::uuid; t chat_threads; previous uuid; member uuid:=(_data->>'user_id')::uuid;
 me uuid:=auth.uid(); words text:=nullif(trim(_data->>'body'),''); label text:=nullif(trim(_data->>'title'),'');
 admin boolean:=has_org_role(_org,array['admin']::app_role[]); msg chat_messages;
begin
 if not section_allowed(_org,'الدردشة') then raise exception 'القسم غير متاح'; end if;
 if _event<>'read' then
   if rid is null then raise exception 'معرّف العملية مطلوب'; end if;
   previous:=commerce_receipt(_org,'chat.'||_event,rid);
   if previous is not null then return previous; end if;
 end if;
 if _event='direct' then
   if member is null or me=member or not exists(select from chat_contacts where user_id=member and organization_id=_org) then
    raise exception 'اختر عضوًا نشطًا من الشركة'; end if;
   insert into chat_threads(organization_id,kind,title,user_a,user_b,created_by)
     values(_org,'team','محادثة خاصة',least(member,me),greatest(member,me),me)
     on conflict(organization_id,user_a,user_b) do update set title=excluded.title returning * into t;
 elsif _event='broadcast' then
   if not admin then raise exception 'رسائل الإدارة للمشرفين فقط'; end if;
   insert into chat_threads(organization_id,kind,title,created_by,system_topic)
    values(_org,'admin','رسائل الإدارة العامة',me,'announcements')
    on conflict(organization_id,system_topic) do update set title=excluded.title returning * into t;
 elsif _event='team' then
   if not admin or label is null or length(label)>90 then raise exception 'إنشاء المجموعة يتطلب اسمًا وإذن المشرف'; end if;
   insert into chat_threads(organization_id,kind,title,created_by) values(_org,'team',label,me) returning * into t;
 else
   select * into t from chat_threads where id=(_data->>'thread_id')::uuid and organization_id=_org for update;
   if t.id is null or not may_read_thread(_org,t.id) then raise exception 'المحادثة غير متاحة'; end if;
 end if;
 if _event='read' then
   select * into strict msg from chat_messages where id=(_data->>'message_id')::uuid and thread_id=t.id and organization_id=_org;
   insert into chat_reads(organization_id,user_id,thread_id,through_seq) values(_org,me,t.id,msg.seq)
   on conflict(thread_id,user_id) do update set through_seq=greatest(chat_reads.through_seq,excluded.through_seq);
   return t.id;
 elsif _event in ('pin','unpin') then
   if not admin or t.kind<>'admin' then raise exception 'غير مسموح'; end if;
   if _event='pin' then
     select * into strict msg from chat_messages where id=(_data->>'message_id')::uuid and thread_id=t.id and organization_id=_org;
   end if;
   update chat_threads set pinned_id=msg.id where id=t.id;
 elsif _event in ('post','direct','broadcast','team') then
   if t.kind='notification' or (t.kind='admin' and not admin) then raise exception 'هذه القناة للقراءة فقط'; end if;
   if t.user_a is not null and (select count(*) from chat_contacts where organization_id=_org and user_id in(t.user_a,t.user_b))<>2 then
     raise exception 'أحد طرفي المحادثة غير متاح'; end if;
   if words is null or length(words)>4000 then raise exception 'أدخل رسالة من 1 إلى 4000 حرف'; end if;
   insert into chat_messages(organization_id,thread_id,sender_id,body) values(_org,t.id,me,words) returning * into msg;
   if t.kind='admin' and _data->>'pin'='true' then update chat_threads set pinned_id=msg.id where id=t.id; end if;
 else raise exception 'عملية محادثة غير معروفة'; end if;
 return commerce_receipt(_org,'chat.'||_event,rid,t.id);
end $$;
revoke all on function public.chat_action(uuid,text,jsonb) from public,anon;
grant execute on function public.chat_action(uuid,text,jsonb) to authenticated;

-- One order notification per event. No external delivery.
create function public.notify_order() returns trigger language plpgsql security definer set search_path=public as $$
declare org uuid:=new.organization_id; ref text; src text; tag text; state text; tid uuid;
begin
 if tg_table_name='order_workflow' then
    if new.channel_id is not null or new.channel<>'manual' then return null; end if;
    if tg_op='UPDATE' and old.stage is not distinct from new.stage then return null; end if;
    ref:=new.order_ref; src:='manual'; state:=new.stage;
 else
    if new.kind not in ('order','return') or not exists(select from sales_channels c where c.id=new.channel_id
      and c.organization_id=org and not c.is_demo and c.inventory_from<=new.occurred_at) then return null; end if;
    if tg_op='UPDATE' and old.status is not distinct from new.status then return null; end if;
    src:='bol'; ref:=new.external_id;
    if new.kind='return' then state:='return'; else state:=lower(coalesce(new.status,'new')); end if;
 end if;
 tag:=case state when 'new' then 'طلب جديد' when 'open' then 'طلب جديد' when 'confirmed' then 'تأكيد الطلب'
  when 'preparing' then 'قيد التجهيز' when 'awaiting_shipment' then 'بانتظار الشحن' when 'shipped' then 'تم الشحن'
  when 'delivered' then 'تم التسليم' when 'cancelled' then 'إلغاء الطلب' when 'returned' then 'تم فحص المرتجع'
  when 'return' then 'إشعار مرتجع' else 'تحديث الطلب' end;
 insert into chat_threads(organization_id,kind,title,system_topic) values(org,'notification','إشعارات الطلبات والتنبيهات','orders')
   on conflict(organization_id,system_topic) do update set title=excluded.title returning id into tid;
 insert into chat_messages(organization_id,thread_id,system_key,order_reference,source,channel_id,body)
  values(org,tid,src||':'||new.id||':'||state,ref,case when state='return' then 'return' else src end,new.channel_id,tag||' · '||ref)
 on conflict(organization_id,system_key) do nothing;
 return null;
end $$;
revoke all on function public.notify_order() from public,anon,authenticated;
create trigger notify_manual_order after insert or update of stage on public.order_workflow for each row execute function public.notify_order();
create trigger notify_retail_order after insert or update of status on public.bol_readonly_records for each row execute function public.notify_order();
