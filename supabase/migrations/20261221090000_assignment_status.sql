-- Leaving a supervisor seat vacant removes access without erasing the
-- directory entry. Expose that distinction to membership administrators.
create or replace view public.company_directory with (security_barrier=true) as
 select m.organization_id,m.user_id,m.role,m.created_at,m.last_seen_at,m.staff_code,
  p.email,p.display_name,coalesce(ms.disabled,false) as disabled,
  array(select s from unnest(array['الرئيسية','المنتجات','الطلبات','المستودع','القنوات','التجار','المالية','المستخدمون','الدردشة','الإعدادات']) as s
    where section_for_member(m.organization_id,m.user_id,s)) as sections,
  (m.role='admin' and exists(select from sales_channels c where c.organization_id=m.organization_id and not c.is_demo)
    and not exists(select from sales_channels c where c.organization_id=m.organization_id and not c.is_demo and c.supervisor_id=m.user_id)) as assignment_pending
 from organization_members m left join profiles p on p.id=m.user_id left join member_status ms using(organization_id,user_id)
 where is_org_member(m.organization_id) and (m.user_id=auth.uid() or section_allowed(m.organization_id,'المستخدمون'));

create or replace view public.chat_contacts with (security_barrier=true) as
 select m.organization_id,m.user_id,m.role,m.last_seen_at,coalesce(nullif(p.display_name,''),split_part(p.email,'@',1),m.staff_code) as name
 from organization_members m left join profiles p on p.id=m.user_id left join member_status s using(organization_id,user_id)
 left join section_permissions g on g.organization_id=m.organization_id and g.user_id=m.user_id and g.section='الدردشة'
 where section_allowed(m.organization_id,'الدردشة') and not coalesce(s.disabled,false)
   and (m.role<>'admin' or exists(select from sales_channels c where c.organization_id=m.organization_id and not c.is_demo and c.supervisor_id=m.user_id)
      or not exists(select from sales_channels c where c.organization_id=m.organization_id and not c.is_demo)) and (m.role='owner' or coalesce(g.allowed,true));
