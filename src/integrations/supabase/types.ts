export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string;
          created_at: string;
          entity: string;
          entity_id: string | null;
          id: number;
          new_data: Json | null;
          old_data: Json | null;
          organization_id: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          created_at?: string;
          entity: string;
          entity_id?: string | null;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          organization_id?: string | null;
          user_id?: string | null;
        };
        Update: {
          action?: string;
          created_at?: string;
          entity?: string;
          entity_id?: string | null;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          organization_id?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "audit_log_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      automation_rules: {
        Row: {
          action: NonNullable<Json>;
          active: boolean;
          condition: NonNullable<Json>;
          created_at: string;
          id: string;
          name: string;
          organization_id: string;
          priority: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          action?: NonNullable<Json>;
          active?: boolean;
          condition?: NonNullable<Json>;
          created_at?: string;
          id?: string;
          name: string;
          organization_id: string;
          priority?: number;
          updated_at?: string;
        };
        Update: {
          action?: NonNullable<Json>;
          active?: boolean;
          condition?: NonNullable<Json>;
          created_at?: string;
          id?: string;
          name?: string;
          organization_id?: string;
          priority?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "automation_rules_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      bol_account_shipping_defaults: {
        Row: {
          default_method: string;
          organization_id: string;
          seller_account: string;
          updated_at: string;
          vvb_registered: boolean | null;
        };
        ComputedFields: never;
        Insert: {
          default_method?: string;
          organization_id: string;
          seller_account: string;
          updated_at?: string;
          vvb_registered?: boolean | null;
        };
        Update: {
          default_method?: string;
          organization_id?: string;
          seller_account?: string;
          updated_at?: string;
          vvb_registered?: boolean | null;
        };
        Relationships: [
          {
            foreignKeyName: "bol_account_shipping_defaults_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      bol_accounts: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          credential_ref: string;
          id: string;
          margin_score: number;
          name: string;
          organization_id: string;
          priority: number;
          scarcity_mode: string;
          scarcity_threshold: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          credential_ref: string;
          id?: string;
          margin_score?: number;
          name: string;
          organization_id: string;
          priority?: number;
          scarcity_mode?: string;
          scarcity_threshold?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          credential_ref?: string;
          id?: string;
          margin_score?: number;
          name?: string;
          organization_id?: string;
          priority?: number;
          scarcity_mode?: string;
          scarcity_threshold?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bol_accounts_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      bol_order_imports: {
        Row: {
          bol_order_id: string;
          created_at: string;
          ean: string | null;
          id: string;
          mother_reference: string | null;
          organization_id: string;
          quantity: number;
          reason: string | null;
          seller_account: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          bol_order_id: string;
          created_at?: string;
          ean?: string | null;
          id?: string;
          mother_reference?: string | null;
          organization_id: string;
          quantity: number;
          reason?: string | null;
          seller_account: string;
          status: string;
        };
        Update: {
          bol_order_id?: string;
          created_at?: string;
          ean?: string | null;
          id?: string;
          mother_reference?: string | null;
          organization_id?: string;
          quantity?: number;
          reason?: string | null;
          seller_account?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bol_order_imports_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      bol_readonly_records: {
        Row: {
          amount_cents: number | null;
          channel_id: string;
          external_id: string;
          id: string;
          inventory_note: string | null;
          inventory_status: string | null;
          kind: string;
          occurred_at: string | null;
          organization_id: string;
          raw: NonNullable<Json>;
          status: string | null;
          synced_at: string;
          project_retail_order: string | null;
        };
        ComputedFields: "project_retail_order";
        Insert: {
          amount_cents?: number | null;
          channel_id: string;
          external_id: string;
          id?: string;
          inventory_note?: string | null;
          inventory_status?: string | null;
          kind: string;
          occurred_at?: string | null;
          organization_id: string;
          raw?: NonNullable<Json>;
          status?: string | null;
          synced_at?: string;
        };
        Update: {
          amount_cents?: number | null;
          channel_id?: string;
          external_id?: string;
          id?: string;
          inventory_note?: string | null;
          inventory_status?: string | null;
          kind?: string;
          occurred_at?: string | null;
          organization_id?: string;
          raw?: NonNullable<Json>;
          status?: string | null;
          synced_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bol_readonly_records_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "channel_summary";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bol_readonly_records_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["id"];
          },
        ];
      };
      bol_shipping_labels: {
        Row: {
          bol_order_id: string;
          charged: boolean;
          create_payload: NonNullable<Json>;
          created_at: string;
          handover_details: Json | null;
          id: string;
          label_price_cents: number | null;
          label_type: string | null;
          method: string;
          order_items: NonNullable<Json>;
          organization_id: string;
          print_count: number;
          seller_account: string;
          ship_payload: Json | null;
          shipping_label_id: string | null;
          shipping_label_offer_id: string;
          simulated: boolean;
          track_and_trace: string | null;
          transporter_code: string | null;
          valid_until_date: string | null;
        };
        ComputedFields: never;
        Insert: {
          bol_order_id: string;
          charged?: boolean;
          create_payload: NonNullable<Json>;
          created_at?: string;
          handover_details?: Json | null;
          id?: string;
          label_price_cents?: number | null;
          label_type?: string | null;
          method: string;
          order_items: NonNullable<Json>;
          organization_id: string;
          print_count?: number;
          seller_account: string;
          ship_payload?: Json | null;
          shipping_label_id?: string | null;
          shipping_label_offer_id: string;
          simulated?: boolean;
          track_and_trace?: string | null;
          transporter_code?: string | null;
          valid_until_date?: string | null;
        };
        Update: {
          bol_order_id?: string;
          charged?: boolean;
          create_payload?: NonNullable<Json>;
          created_at?: string;
          handover_details?: Json | null;
          id?: string;
          label_price_cents?: number | null;
          label_type?: string | null;
          method?: string;
          order_items?: NonNullable<Json>;
          organization_id?: string;
          print_count?: number;
          seller_account?: string;
          ship_payload?: Json | null;
          shipping_label_id?: string | null;
          shipping_label_offer_id?: string;
          simulated?: boolean;
          track_and_trace?: string | null;
          transporter_code?: string | null;
          valid_until_date?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "bol_shipping_labels_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      bom_lines: {
        Row: {
          component_id: string;
          created_at: string;
          id: string;
          product_id: string;
          quantity_required: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          created_at?: string;
          id?: string;
          product_id: string;
          quantity_required: number;
          updated_at?: string;
        };
        Update: {
          component_id?: string;
          created_at?: string;
          id?: string;
          product_id?: string;
          quantity_required?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bom_lines_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bom_lines_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_component_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bom_lines_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_reorder_suggestions";
            referencedColumns: ["component_id"];
          },
          {
            foreignKeyName: "bom_lines_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bom_lines_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "v_product_availability";
            referencedColumns: ["id"];
          },
        ];
      };
      channel_credentials: {
        Row: {
          channel_id: string;
          client_id: string;
          client_id_last4: string;
          created_at: string;
          last_error: string | null;
          organization_id: string;
          secret_ciphertext: string;
          secret_iv: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          channel_id: string;
          client_id: string;
          client_id_last4: string;
          created_at?: string;
          last_error?: string | null;
          organization_id: string;
          secret_ciphertext: string;
          secret_iv: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          channel_id?: string;
          client_id?: string;
          client_id_last4?: string;
          created_at?: string;
          last_error?: string | null;
          organization_id?: string;
          secret_ciphertext?: string;
          secret_iv?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "channel_credentials_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: true;
            referencedRelation: "channel_summary";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "channel_credentials_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: true;
            referencedRelation: "sales_channels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "channel_credentials_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      channel_listings: {
        Row: {
          active: boolean;
          attrs_synced_at: string | null;
          bol_colour: string | null;
          bol_contents: string | null;
          bol_corrected_stock: number | null;
          bol_pack: number | null;
          bol_product_id: string | null;
          bol_stock: number | null;
          catalog_checked_at: string | null;
          channel_id: string;
          condition: string | null;
          countries: string[] | null;
          created_at: string;
          desired_publish_qty: number | null;
          enriched_at: string | null;
          external_ean: string | null;
          external_offer_id: string | null;
          for_sale: boolean | null;
          fulfillment_method: Database["public"]["Enums"]["fulfillment_method"];
          id: string;
          inventory_owner: Database["public"]["Enums"]["inventory_owner"];
          last_pushed_at: string | null;
          last_pushed_qty: number | null;
          last_synced_at: string | null;
          mapping_status: Database["public"]["Enums"]["mapping_status"];
          note: string | null;
          organization_id: string;
          product_id: string | null;
          raw: Json | null;
          reference: string | null;
          remote_modified_at: string | null;
          remote_reported_qty: number | null;
          sync_status: string;
          title: string | null;
          unit_price: number | null;
          updated_at: string;
          variant_color: string | null;
          variant_label: string | null;
          variant_pack: number | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          attrs_synced_at?: string | null;
          bol_colour?: string | null;
          bol_contents?: string | null;
          bol_corrected_stock?: number | null;
          bol_pack?: number | null;
          bol_product_id?: string | null;
          bol_stock?: number | null;
          catalog_checked_at?: string | null;
          channel_id: string;
          condition?: string | null;
          countries?: string[] | null;
          created_at?: string;
          desired_publish_qty?: number | null;
          enriched_at?: string | null;
          external_ean?: string | null;
          external_offer_id?: string | null;
          for_sale?: boolean | null;
          fulfillment_method?: Database["public"]["Enums"]["fulfillment_method"];
          id?: string;
          inventory_owner?: Database["public"]["Enums"]["inventory_owner"];
          last_pushed_at?: string | null;
          last_pushed_qty?: number | null;
          last_synced_at?: string | null;
          mapping_status?: Database["public"]["Enums"]["mapping_status"];
          note?: string | null;
          organization_id: string;
          product_id?: string | null;
          raw?: Json | null;
          reference?: string | null;
          remote_modified_at?: string | null;
          remote_reported_qty?: number | null;
          sync_status?: string;
          title?: string | null;
          unit_price?: number | null;
          updated_at?: string;
          variant_color?: string | null;
          variant_label?: string | null;
          variant_pack?: number | null;
        };
        Update: {
          active?: boolean;
          attrs_synced_at?: string | null;
          bol_colour?: string | null;
          bol_contents?: string | null;
          bol_corrected_stock?: number | null;
          bol_pack?: number | null;
          bol_product_id?: string | null;
          bol_stock?: number | null;
          catalog_checked_at?: string | null;
          channel_id?: string;
          condition?: string | null;
          countries?: string[] | null;
          created_at?: string;
          desired_publish_qty?: number | null;
          enriched_at?: string | null;
          external_ean?: string | null;
          external_offer_id?: string | null;
          for_sale?: boolean | null;
          fulfillment_method?: Database["public"]["Enums"]["fulfillment_method"];
          id?: string;
          inventory_owner?: Database["public"]["Enums"]["inventory_owner"];
          last_pushed_at?: string | null;
          last_pushed_qty?: number | null;
          last_synced_at?: string | null;
          mapping_status?: Database["public"]["Enums"]["mapping_status"];
          note?: string | null;
          organization_id?: string;
          product_id?: string | null;
          raw?: Json | null;
          reference?: string | null;
          remote_modified_at?: string | null;
          remote_reported_qty?: number | null;
          sync_status?: string;
          title?: string | null;
          unit_price?: number | null;
          updated_at?: string;
          variant_color?: string | null;
          variant_label?: string | null;
          variant_pack?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "channel_listings_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "channel_summary";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "channel_listings_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "channel_listings_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "channel_listings_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "channel_listings_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "v_product_availability";
            referencedColumns: ["id"];
          },
        ];
      };
      channel_sync_outbox: {
        Row: {
          channel: string;
          created_at: string;
          direction: string;
          id: number;
          idempotency_key: string;
          organization_id: string;
          payload: NonNullable<Json>;
          simulated: boolean;
        };
        ComputedFields: never;
        Insert: {
          channel: string;
          created_at?: string;
          direction: string;
          id?: never;
          idempotency_key: string;
          organization_id: string;
          payload: NonNullable<Json>;
          simulated?: boolean;
        };
        Update: {
          channel?: string;
          created_at?: string;
          direction?: string;
          id?: never;
          idempotency_key?: string;
          organization_id?: string;
          payload?: NonNullable<Json>;
          simulated?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "channel_sync_outbox_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      channel_sync_runs: {
        Row: {
          channel_id: string;
          finished_at: string | null;
          id: string;
          message: string | null;
          offers_imported: number | null;
          orders_imported: number | null;
          organization_id: string;
          started_at: string;
          status: string;
          trigger: string;
        };
        ComputedFields: never;
        Insert: {
          channel_id: string;
          finished_at?: string | null;
          id?: string;
          message?: string | null;
          offers_imported?: number | null;
          orders_imported?: number | null;
          organization_id: string;
          started_at?: string;
          status?: string;
          trigger: string;
        };
        Update: {
          channel_id?: string;
          finished_at?: string | null;
          id?: string;
          message?: string | null;
          offers_imported?: number | null;
          orders_imported?: number | null;
          organization_id?: string;
          started_at?: string;
          status?: string;
          trigger?: string;
        };
        Relationships: [
          {
            foreignKeyName: "channel_sync_runs_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "channel_summary";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "channel_sync_runs_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "channel_sync_runs_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      chat_messages: {
        Row: {
          body: string;
          channel_id: string | null;
          created_at: string;
          id: string;
          order_reference: string | null;
          organization_id: string;
          sender_email: string | null;
          sender_id: string | null;
          seq: number;
          source: string | null;
          system_key: string | null;
          thread_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          channel_id?: string | null;
          created_at?: string;
          id?: string;
          order_reference?: string | null;
          organization_id: string;
          sender_email?: string | null;
          sender_id?: string | null;
          seq?: never;
          source?: string | null;
          system_key?: string | null;
          thread_id: string;
        };
        Update: {
          body?: string;
          channel_id?: string | null;
          created_at?: string;
          id?: string;
          order_reference?: string | null;
          organization_id?: string;
          sender_email?: string | null;
          sender_id?: string | null;
          seq?: never;
          source?: string | null;
          system_key?: string | null;
          thread_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chat_messages_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_messages_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "chat_inbox";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_messages_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "chat_threads";
            referencedColumns: ["id"];
          },
        ];
      };
      chat_reads: {
        Row: {
          organization_id: string;
          thread_id: string;
          through_seq: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          organization_id: string;
          thread_id: string;
          through_seq: number;
          user_id: string;
        };
        Update: {
          organization_id?: string;
          thread_id?: string;
          through_seq?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chat_reads_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_reads_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "chat_inbox";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_reads_thread_id_fkey";
            columns: ["thread_id"];
            isOneToOne: false;
            referencedRelation: "chat_threads";
            referencedColumns: ["id"];
          },
        ];
      };
      chat_threads: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          kind: string;
          organization_id: string;
          pinned_id: string | null;
          system_topic: string | null;
          title: string;
          user_a: string | null;
          user_b: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind?: string;
          organization_id: string;
          pinned_id?: string | null;
          system_topic?: string | null;
          title: string;
          user_a?: string | null;
          user_b?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          kind?: string;
          organization_id?: string;
          pinned_id?: string | null;
          system_topic?: string | null;
          title?: string;
          user_a?: string | null;
          user_b?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "chat_threads_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_threads_pinned_id_fkey";
            columns: ["pinned_id"];
            isOneToOne: false;
            referencedRelation: "chat_messages";
            referencedColumns: ["id"];
          },
        ];
      };
      commerce_requests: {
        Row: {
          action: string;
          actor: string;
          created_at: string;
          organization_id: string;
          request_id: string;
          result: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor: string;
          created_at?: string;
          organization_id: string;
          request_id: string;
          result?: string | null;
        };
        Update: {
          action?: string;
          actor?: string;
          created_at?: string;
          organization_id?: string;
          request_id?: string;
          result?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "commerce_requests_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      company_invoicing: {
        Row: {
          accent: string;
          next_number: number;
          organization_id: string;
          prefix: string;
          template: string;
          thank_you: string | null;
          updated_at: string;
          vat_bps: number | null;
        };
        ComputedFields: never;
        Insert: {
          accent?: string;
          next_number?: number;
          organization_id: string;
          prefix?: string;
          template?: string;
          thank_you?: string | null;
          updated_at?: string;
          vat_bps?: number | null;
        };
        Update: {
          accent?: string;
          next_number?: number;
          organization_id?: string;
          prefix?: string;
          template?: string;
          thank_you?: string | null;
          updated_at?: string;
          vat_bps?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "company_invoicing_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      company_selection: {
        Row: {
          organization_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          organization_id: string;
          user_id: string;
        };
        Update: {
          organization_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "company_selection_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      component_stock: {
        Row: {
          component_id: string;
          physical_qty: number;
          reserved_qty: number;
          updated_at: string;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          physical_qty?: number;
          reserved_qty?: number;
          updated_at?: string;
          warehouse_id: string;
        };
        Update: {
          component_id?: string;
          physical_qty?: number;
          reserved_qty?: number;
          updated_at?: string;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "component_stock_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "component_stock_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_component_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "component_stock_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_reorder_suggestions";
            referencedColumns: ["component_id"];
          },
          {
            foreignKeyName: "component_stock_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      components: {
        Row: {
          active: boolean;
          archived_at: string | null;
          barcode: string | null;
          created_at: string;
          id: string;
          low_stock_threshold: number;
          name: string;
          organization_id: string;
          safety_stock: number;
          sku: string;
          unit_of_measure: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          archived_at?: string | null;
          barcode?: string | null;
          created_at?: string;
          id?: string;
          low_stock_threshold?: number;
          name: string;
          organization_id: string;
          safety_stock?: number;
          sku: string;
          unit_of_measure?: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          archived_at?: string | null;
          barcode?: string | null;
          created_at?: string;
          id?: string;
          low_stock_threshold?: number;
          name?: string;
          organization_id?: string;
          safety_stock?: number;
          sku?: string;
          unit_of_measure?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "components_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      cycle_counts: {
        Row: {
          component_id: string;
          counted_by: string | null;
          counted_qty: number;
          created_at: string;
          expected_qty: number;
          id: string;
          location_id: string;
          organization_id: string;
          variance: number | null;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          counted_by?: string | null;
          counted_qty: number;
          created_at?: string;
          expected_qty: number;
          id?: string;
          location_id: string;
          organization_id: string;
          variance?: never;
        };
        Update: {
          component_id?: string;
          counted_by?: string | null;
          counted_qty?: number;
          created_at?: string;
          expected_qty?: number;
          id?: string;
          location_id?: string;
          organization_id?: string;
          variance?: never;
        };
        Relationships: [
          {
            foreignKeyName: "cycle_counts_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cycle_counts_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_component_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cycle_counts_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_reorder_suggestions";
            referencedColumns: ["component_id"];
          },
          {
            foreignKeyName: "cycle_counts_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "warehouse_locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cycle_counts_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      goods_receipt_lines: {
        Row: {
          goods_receipt_id: string;
          id: string;
          organization_id: string;
          purchase_order_line_id: string;
          quantity: number;
        };
        ComputedFields: never;
        Insert: {
          goods_receipt_id: string;
          id?: string;
          organization_id: string;
          purchase_order_line_id: string;
          quantity: number;
        };
        Update: {
          goods_receipt_id?: string;
          id?: string;
          organization_id?: string;
          purchase_order_line_id?: string;
          quantity?: number;
        };
        Relationships: [
          {
            foreignKeyName: "goods_receipt_lines_goods_receipt_id_fkey";
            columns: ["goods_receipt_id"];
            isOneToOne: false;
            referencedRelation: "goods_receipts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "goods_receipt_lines_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "goods_receipt_lines_purchase_order_line_id_fkey";
            columns: ["purchase_order_line_id"];
            isOneToOne: false;
            referencedRelation: "purchase_order_lines";
            referencedColumns: ["id"];
          },
        ];
      };
      goods_receipts: {
        Row: {
          created_at: string;
          id: string;
          location_id: string;
          organization_id: string;
          purchase_order_id: string;
          received_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          location_id: string;
          organization_id: string;
          purchase_order_id: string;
          received_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          location_id?: string;
          organization_id?: string;
          purchase_order_id?: string;
          received_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "goods_receipts_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "warehouse_locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "goods_receipts_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "goods_receipts_purchase_order_id_fkey";
            columns: ["purchase_order_id"];
            isOneToOne: false;
            referencedRelation: "purchase_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      institution_requests: {
        Row: {
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          id: string;
          institution_name: string;
          organization_id: string;
          requested_by: string | null;
          status: string;
          target_org: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: string;
          institution_name: string;
          organization_id: string;
          requested_by?: string | null;
          status?: string;
          target_org?: string | null;
        };
        Update: {
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: string;
          institution_name?: string;
          organization_id?: string;
          requested_by?: string | null;
          status?: string;
          target_org?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "institution_requests_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "institution_requests_target_org_fkey";
            columns: ["target_org"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      integrations_registry: {
        Row: {
          id: string;
          kind: string;
          live_write: boolean;
          state: string;
        };
        ComputedFields: never;
        Insert: {
          id: string;
          kind: string;
          live_write?: boolean;
          state: string;
        };
        Update: {
          id?: string;
          kind?: string;
          live_write?: boolean;
          state?: string;
        };
        Relationships: [];
      };
      inventory_outbox: {
        Row: {
          attempts: number;
          channel_id: string;
          completed_at: string | null;
          created_at: string;
          desired_qty: number;
          id: number;
          idempotency_key: string;
          last_error: string | null;
          listing_id: string;
          operation: string;
          organization_id: string;
          payload: NonNullable<Json>;
          payload_hash: string;
          sent_at: string | null;
          status: Database["public"]["Enums"]["outbox_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          channel_id: string;
          completed_at?: string | null;
          created_at?: string;
          desired_qty: number;
          id?: never;
          idempotency_key: string;
          last_error?: string | null;
          listing_id: string;
          operation?: string;
          organization_id: string;
          payload: NonNullable<Json>;
          payload_hash: string;
          sent_at?: string | null;
          status?: Database["public"]["Enums"]["outbox_status"];
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          channel_id?: string;
          completed_at?: string | null;
          created_at?: string;
          desired_qty?: number;
          id?: never;
          idempotency_key?: string;
          last_error?: string | null;
          listing_id?: string;
          operation?: string;
          organization_id?: string;
          payload?: NonNullable<Json>;
          payload_hash?: string;
          sent_at?: string | null;
          status?: Database["public"]["Enums"]["outbox_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_outbox_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "channel_summary";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_outbox_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_outbox_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "channel_listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_outbox_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "v_listing_sync";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_outbox_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      location_movements: {
        Row: {
          component_id: string;
          created_at: string;
          created_by: string | null;
          delta: number;
          id: number;
          location_id: string;
          organization_id: string;
          quantity_after: number;
          reason: string;
          reference_id: string | null;
          reference_type: string | null;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          created_at?: string;
          created_by?: string | null;
          delta: number;
          id?: never;
          location_id: string;
          organization_id: string;
          quantity_after: number;
          reason: string;
          reference_id?: string | null;
          reference_type?: string | null;
        };
        Update: {
          component_id?: string;
          created_at?: string;
          created_by?: string | null;
          delta?: number;
          id?: never;
          location_id?: string;
          organization_id?: string;
          quantity_after?: number;
          reason?: string;
          reference_id?: string | null;
          reference_type?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "location_movements_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "location_movements_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_component_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "location_movements_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_reorder_suggestions";
            referencedColumns: ["component_id"];
          },
          {
            foreignKeyName: "location_movements_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "warehouse_locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "location_movements_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      location_stock: {
        Row: {
          component_id: string;
          id: string;
          location_id: string;
          organization_id: string;
          quantity: number;
          reserved: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          id?: string;
          location_id: string;
          organization_id: string;
          quantity?: number;
          reserved?: number;
          updated_at?: string;
        };
        Update: {
          component_id?: string;
          id?: string;
          location_id?: string;
          organization_id?: string;
          quantity?: number;
          reserved?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "location_stock_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "location_stock_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_component_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "location_stock_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_reorder_suggestions";
            referencedColumns: ["component_id"];
          },
          {
            foreignKeyName: "location_stock_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "warehouse_locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "location_stock_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      member_status: {
        Row: {
          disabled: boolean;
          organization_id: string;
          supervisor_email: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          disabled?: boolean;
          organization_id: string;
          supervisor_email?: string | null;
          user_id: string;
        };
        Update: {
          disabled?: boolean;
          organization_id?: string;
          supervisor_email?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_status_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      mother_account_policies: {
        Row: {
          account_cap: number | null;
          bol_account_id: string;
          guaranteed_reserve: number;
          mother_id: string;
          organization_id: string;
        };
        ComputedFields: never;
        Insert: {
          account_cap?: number | null;
          bol_account_id: string;
          guaranteed_reserve?: number;
          mother_id: string;
          organization_id: string;
        };
        Update: {
          account_cap?: number | null;
          bol_account_id?: string;
          guaranteed_reserve?: number;
          mother_id?: string;
          organization_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mother_account_policies_bol_account_id_fkey";
            columns: ["bol_account_id"];
            isOneToOne: false;
            referencedRelation: "bol_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_account_policies_mother_id_fkey";
            columns: ["mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_account_policies_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      mother_activity: {
        Row: {
          actor_id: string | null;
          child_offer_id: string | null;
          created_at: string;
          detail: string;
          event: string;
          id: number;
          mother_id: string | null;
          organization_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          child_offer_id?: string | null;
          created_at?: string;
          detail?: string;
          event: string;
          id?: never;
          mother_id?: string | null;
          organization_id: string;
        };
        Update: {
          actor_id?: string | null;
          child_offer_id?: string | null;
          created_at?: string;
          detail?: string;
          event?: string;
          id?: never;
          mother_id?: string | null;
          organization_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mother_activity_child_offer_id_fkey";
            columns: ["child_offer_id"];
            isOneToOne: false;
            referencedRelation: "mother_child_offers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_activity_mother_id_fkey";
            columns: ["mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_activity_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      mother_bol_data_change_log: {
        Row: {
          child_offer_id: string;
          created_at: string;
          field: string;
          from_value: string | null;
          id: number;
          organization_id: string;
          to_value: string | null;
        };
        ComputedFields: never;
        Insert: {
          child_offer_id: string;
          created_at?: string;
          field: string;
          from_value?: string | null;
          id?: never;
          organization_id: string;
          to_value?: string | null;
        };
        Update: {
          child_offer_id?: string;
          created_at?: string;
          field?: string;
          from_value?: string | null;
          id?: never;
          organization_id?: string;
          to_value?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mother_bol_data_change_log_child_offer_id_fkey";
            columns: ["child_offer_id"];
            isOneToOne: false;
            referencedRelation: "mother_child_offers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_bol_data_change_log_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      mother_child_offers: {
        Row: {
          account_reference: string | null;
          bol_account_id: string | null;
          bol_data_fetched_at: string | null;
          bol_image_url: string | null;
          bol_name: string | null;
          bol_offer_id: string | null;
          channel: string;
          channel_id: string | null;
          child_sku: string | null;
          commission_quoted_at: string | null;
          created_at: string;
          ean: string | null;
          fulfillment: string;
          id: string;
          last_pushed_at: string | null;
          last_pushed_qty: number | null;
          locally_paused: boolean;
          lvb_stock: number | null;
          mapping_status: string;
          mother_id: string | null;
          organization_id: string;
          paused: boolean;
          pieces_from_mother: number;
          price_cents: number | null;
          quoted_commission_cents: number | null;
          quoted_price_cents: number | null;
          reference_conflict: boolean;
          seller_account: string;
          source_listing_id: string | null;
          stock_cap: number | null;
          stock_floor: number | null;
          store_name: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          account_reference?: string | null;
          bol_account_id?: string | null;
          bol_data_fetched_at?: string | null;
          bol_image_url?: string | null;
          bol_name?: string | null;
          bol_offer_id?: string | null;
          channel?: string;
          channel_id?: string | null;
          child_sku?: string | null;
          commission_quoted_at?: string | null;
          created_at?: string;
          ean?: string | null;
          fulfillment?: string;
          id?: string;
          last_pushed_at?: string | null;
          last_pushed_qty?: number | null;
          locally_paused?: boolean;
          lvb_stock?: number | null;
          mapping_status?: string;
          mother_id?: string | null;
          organization_id: string;
          paused?: boolean;
          pieces_from_mother?: number;
          price_cents?: number | null;
          quoted_commission_cents?: number | null;
          quoted_price_cents?: number | null;
          reference_conflict?: boolean;
          seller_account: string;
          source_listing_id?: string | null;
          stock_cap?: number | null;
          stock_floor?: number | null;
          store_name?: string | null;
          updated_at?: string;
        };
        Update: {
          account_reference?: string | null;
          bol_account_id?: string | null;
          bol_data_fetched_at?: string | null;
          bol_image_url?: string | null;
          bol_name?: string | null;
          bol_offer_id?: string | null;
          channel?: string;
          channel_id?: string | null;
          child_sku?: string | null;
          commission_quoted_at?: string | null;
          created_at?: string;
          ean?: string | null;
          fulfillment?: string;
          id?: string;
          last_pushed_at?: string | null;
          last_pushed_qty?: number | null;
          locally_paused?: boolean;
          lvb_stock?: number | null;
          mapping_status?: string;
          mother_id?: string | null;
          organization_id?: string;
          paused?: boolean;
          pieces_from_mother?: number;
          price_cents?: number | null;
          quoted_commission_cents?: number | null;
          quoted_price_cents?: number | null;
          reference_conflict?: boolean;
          seller_account?: string;
          source_listing_id?: string | null;
          stock_cap?: number | null;
          stock_floor?: number | null;
          store_name?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mother_child_offers_bol_account_id_fkey";
            columns: ["bol_account_id"];
            isOneToOne: false;
            referencedRelation: "bol_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_child_offers_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "channel_summary";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_child_offers_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_child_offers_mother_id_fkey";
            columns: ["mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_child_offers_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_child_offers_source_listing_id_fkey";
            columns: ["source_listing_id"];
            isOneToOne: false;
            referencedRelation: "channel_listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_child_offers_source_listing_id_fkey";
            columns: ["source_listing_id"];
            isOneToOne: false;
            referencedRelation: "v_listing_sync";
            referencedColumns: ["id"];
          },
        ];
      };
      mother_composite_lines: {
        Row: {
          component_mother_id: string;
          composite_mother_id: string;
          created_at: string;
          organization_id: string;
          qty_per_unit: number;
        };
        ComputedFields: never;
        Insert: {
          component_mother_id: string;
          composite_mother_id: string;
          created_at?: string;
          organization_id: string;
          qty_per_unit: number;
        };
        Update: {
          component_mother_id?: string;
          composite_mother_id?: string;
          created_at?: string;
          organization_id?: string;
          qty_per_unit?: number;
        };
        Relationships: [
          {
            foreignKeyName: "mother_composite_lines_component_mother_id_fkey";
            columns: ["component_mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_composite_lines_composite_mother_id_fkey";
            columns: ["composite_mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_composite_lines_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      mother_products: {
        Row: {
          active: boolean;
          base_price_cents: number | null;
          brand: string | null;
          category: string | null;
          color: string | null;
          commission_cents: number | null;
          created_at: string;
          id: string;
          image_url: string | null;
          internal_barcode: string | null;
          kind: string;
          margin_target_bps: number;
          name: string;
          on_hand: number;
          organization_id: string;
          origin_mother_id: string | null;
          platform_code: string | null;
          purchase_price_cents: number | null;
          reorder_point: number;
          reserved: number;
          retired_at: string | null;
          safety_buffer: number;
          seed_quantity: number | null;
          seed_transaction: number | null;
          shipping_cents: number | null;
          size_label: string | null;
          sku: string;
          source_product_id: string | null;
          status: string;
          stock_pending: boolean;
          supplier_id: string | null;
          supplier_reference: string | null;
          updated_at: string;
          warehouse_location: string | null;
          warehouse_location_id: string | null;
          weight_grams: number | null;
          mother_available: number | null;
        };
        ComputedFields: "mother_available";
        Insert: {
          active?: boolean;
          base_price_cents?: number | null;
          brand?: string | null;
          category?: string | null;
          color?: string | null;
          commission_cents?: number | null;
          created_at?: string;
          id?: string;
          image_url?: string | null;
          internal_barcode?: string | null;
          kind?: string;
          margin_target_bps?: number;
          name: string;
          on_hand?: number;
          organization_id: string;
          origin_mother_id?: string | null;
          platform_code?: string | null;
          purchase_price_cents?: number | null;
          reorder_point?: number;
          reserved?: number;
          retired_at?: string | null;
          safety_buffer?: number;
          seed_quantity?: number | null;
          seed_transaction?: number | null;
          shipping_cents?: number | null;
          size_label?: string | null;
          sku: string;
          source_product_id?: string | null;
          status?: string;
          stock_pending?: boolean;
          supplier_id?: string | null;
          supplier_reference?: string | null;
          updated_at?: string;
          warehouse_location?: string | null;
          warehouse_location_id?: string | null;
          weight_grams?: number | null;
        };
        Update: {
          active?: boolean;
          base_price_cents?: number | null;
          brand?: string | null;
          category?: string | null;
          color?: string | null;
          commission_cents?: number | null;
          created_at?: string;
          id?: string;
          image_url?: string | null;
          internal_barcode?: string | null;
          kind?: string;
          margin_target_bps?: number;
          name?: string;
          on_hand?: number;
          organization_id?: string;
          origin_mother_id?: string | null;
          platform_code?: string | null;
          purchase_price_cents?: number | null;
          reorder_point?: number;
          reserved?: number;
          retired_at?: string | null;
          safety_buffer?: number;
          seed_quantity?: number | null;
          seed_transaction?: number | null;
          shipping_cents?: number | null;
          size_label?: string | null;
          sku?: string;
          source_product_id?: string | null;
          status?: string;
          stock_pending?: boolean;
          supplier_id?: string | null;
          supplier_reference?: string | null;
          updated_at?: string;
          warehouse_location?: string | null;
          warehouse_location_id?: string | null;
          weight_grams?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "mother_products_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_products_origin_mother_id_fkey";
            columns: ["origin_mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_products_source_product_id_fkey";
            columns: ["source_product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_products_source_product_id_fkey";
            columns: ["source_product_id"];
            isOneToOne: false;
            referencedRelation: "v_product_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_products_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_products_warehouse_location_id_fkey";
            columns: ["warehouse_location_id"];
            isOneToOne: false;
            referencedRelation: "warehouse_locations";
            referencedColumns: ["id"];
          },
        ];
      };
      mother_recipe_lines: {
        Row: {
          child_offer_id: string;
          mother_id: string;
          qty_per_unit: number;
        };
        ComputedFields: never;
        Insert: {
          child_offer_id: string;
          mother_id: string;
          qty_per_unit: number;
        };
        Update: {
          child_offer_id?: string;
          mother_id?: string;
          qty_per_unit?: number;
        };
        Relationships: [
          {
            foreignKeyName: "mother_recipe_lines_child_offer_id_fkey";
            columns: ["child_offer_id"];
            isOneToOne: false;
            referencedRelation: "mother_child_offers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_recipe_lines_mother_id_fkey";
            columns: ["mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
        ];
      };
      mother_reference_aliases: {
        Row: {
          bol_account_id: string | null;
          created_at: string;
          id: string;
          kind: string;
          mother_id: string;
          organization_id: string;
          value: string;
        };
        ComputedFields: never;
        Insert: {
          bol_account_id?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          mother_id: string;
          organization_id: string;
          value: string;
        };
        Update: {
          bol_account_id?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          mother_id?: string;
          organization_id?: string;
          value?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mother_reference_aliases_bol_account_id_fkey";
            columns: ["bol_account_id"];
            isOneToOne: false;
            referencedRelation: "bol_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_reference_aliases_mother_id_fkey";
            columns: ["mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_reference_aliases_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      mother_reference_review_queue: {
        Row: {
          account_reference: string | null;
          bol_account_id: string | null;
          created_at: string;
          ean: string | null;
          external_order_ref: string | null;
          id: string;
          organization_id: string;
          reason: string;
          state: string;
        };
        ComputedFields: never;
        Insert: {
          account_reference?: string | null;
          bol_account_id?: string | null;
          created_at?: string;
          ean?: string | null;
          external_order_ref?: string | null;
          id?: string;
          organization_id: string;
          reason: string;
          state?: string;
        };
        Update: {
          account_reference?: string | null;
          bol_account_id?: string | null;
          created_at?: string;
          ean?: string | null;
          external_order_ref?: string | null;
          id?: string;
          organization_id?: string;
          reason?: string;
          state?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mother_reference_review_queue_bol_account_id_fkey";
            columns: ["bol_account_id"];
            isOneToOne: false;
            referencedRelation: "bol_accounts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_reference_review_queue_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      mother_reservations: {
        Row: {
          account_reference: string | null;
          child_offer_id: string;
          created_at: string;
          ean: string;
          external_order_ref: string;
          id: string;
          lines: NonNullable<Json>;
          organization_id: string;
          quantity: number;
          seller_account: string | null;
          state: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          account_reference?: string | null;
          child_offer_id: string;
          created_at?: string;
          ean: string;
          external_order_ref: string;
          id?: string;
          lines?: NonNullable<Json>;
          organization_id: string;
          quantity: number;
          seller_account?: string | null;
          state?: string;
          updated_at?: string;
        };
        Update: {
          account_reference?: string | null;
          child_offer_id?: string;
          created_at?: string;
          ean?: string;
          external_order_ref?: string;
          id?: string;
          lines?: NonNullable<Json>;
          organization_id?: string;
          quantity?: number;
          seller_account?: string | null;
          state?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mother_reservations_child_offer_id_fkey";
            columns: ["child_offer_id"];
            isOneToOne: false;
            referencedRelation: "mother_child_offers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_reservations_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      mother_stock_ledger: {
        Row: {
          account_reference: string | null;
          actor_id: string | null;
          child_offer_id: string | null;
          created_at: string;
          delta_on_hand: number;
          delta_reserved: number;
          ean: string | null;
          event: string;
          external_order_ref: string | null;
          id: number;
          lines: NonNullable<Json>;
          mother_id: string | null;
          mother_sku: string | null;
          on_hand_after: number;
          organization_id: string;
          reason: string;
          reserved_after: number;
          seller_account: string | null;
          workflow_line_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          account_reference?: string | null;
          actor_id?: string | null;
          child_offer_id?: string | null;
          created_at?: string;
          delta_on_hand?: number;
          delta_reserved?: number;
          ean?: string | null;
          event: string;
          external_order_ref?: string | null;
          id?: never;
          lines?: NonNullable<Json>;
          mother_id?: string | null;
          mother_sku?: string | null;
          on_hand_after: number;
          organization_id: string;
          reason: string;
          reserved_after: number;
          seller_account?: string | null;
          workflow_line_id?: string | null;
        };
        Update: {
          account_reference?: string | null;
          actor_id?: string | null;
          child_offer_id?: string | null;
          created_at?: string;
          delta_on_hand?: number;
          delta_reserved?: number;
          ean?: string | null;
          event?: string;
          external_order_ref?: string | null;
          id?: never;
          lines?: NonNullable<Json>;
          mother_id?: string | null;
          mother_sku?: string | null;
          on_hand_after?: number;
          organization_id?: string;
          reason?: string;
          reserved_after?: number;
          seller_account?: string | null;
          workflow_line_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mother_stock_ledger_child_offer_id_fkey";
            columns: ["child_offer_id"];
            isOneToOne: false;
            referencedRelation: "mother_child_offers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_stock_ledger_mother_id_fkey";
            columns: ["mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_stock_ledger_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_stock_ledger_workflow_line_id_fkey";
            columns: ["workflow_line_id"];
            isOneToOne: false;
            referencedRelation: "order_workflow_lines";
            referencedColumns: ["id"];
          },
        ];
      };
      mother_stock_push_outbox: {
        Row: {
          account_reference: string | null;
          attempts: number;
          child_offer_id: string;
          created_at: string;
          ean: string;
          error: string | null;
          id: string;
          idempotency_key: string | null;
          organization_id: string;
          payload: NonNullable<Json>;
          seller_account: string | null;
          state: string;
        };
        ComputedFields: never;
        Insert: {
          account_reference?: string | null;
          attempts?: number;
          child_offer_id: string;
          created_at?: string;
          ean: string;
          error?: string | null;
          id?: string;
          idempotency_key?: string | null;
          organization_id: string;
          payload: NonNullable<Json>;
          seller_account?: string | null;
          state?: string;
        };
        Update: {
          account_reference?: string | null;
          attempts?: number;
          child_offer_id?: string;
          created_at?: string;
          ean?: string;
          error?: string | null;
          id?: string;
          idempotency_key?: string | null;
          organization_id?: string;
          payload?: NonNullable<Json>;
          seller_account?: string | null;
          state?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mother_stock_push_outbox_child_offer_id_fkey";
            columns: ["child_offer_id"];
            isOneToOne: false;
            referencedRelation: "mother_child_offers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mother_stock_push_outbox_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      order_lines: {
        Row: {
          created_at: string;
          fulfillment_method: Database["public"]["Enums"]["fulfillment_method"];
          id: string;
          inventory_owner: Database["public"]["Enums"]["inventory_owner"];
          listing_id: string | null;
          order_id: string;
          product_id: string;
          quantity: number;
          remote_status: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          fulfillment_method?: Database["public"]["Enums"]["fulfillment_method"];
          id?: string;
          inventory_owner?: Database["public"]["Enums"]["inventory_owner"];
          listing_id?: string | null;
          order_id: string;
          product_id: string;
          quantity: number;
          remote_status?: string | null;
        };
        Update: {
          created_at?: string;
          fulfillment_method?: Database["public"]["Enums"]["fulfillment_method"];
          id?: string;
          inventory_owner?: Database["public"]["Enums"]["inventory_owner"];
          listing_id?: string | null;
          order_id?: string;
          product_id?: string;
          quantity?: number;
          remote_status?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "order_lines_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "channel_listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_lines_listing_id_fkey";
            columns: ["listing_id"];
            isOneToOne: false;
            referencedRelation: "v_listing_sync";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_lines_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_lines_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_lines_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "v_product_availability";
            referencedColumns: ["id"];
          },
        ];
      };
      order_reservations: {
        Row: {
          component_id: string;
          order_id: string;
          quantity: number;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          order_id: string;
          quantity: number;
          warehouse_id: string;
        };
        Update: {
          component_id?: string;
          order_id?: string;
          quantity?: number;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_reservations_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_reservations_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_component_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_reservations_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_reorder_suggestions";
            referencedColumns: ["component_id"];
          },
          {
            foreignKeyName: "order_reservations_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_reservations_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      order_workflow: {
        Row: {
          amount_cents: number;
          channel: string;
          channel_id: string | null;
          confirmed_at: string | null;
          created_at: string;
          created_by: string | null;
          customer_name: string | null;
          id: string;
          label_source: string | null;
          label_url: string | null;
          order_ref: string;
          organization_id: string;
          package_type: string | null;
          profit_cents: number | null;
          request_data: Json | null;
          return_outcome: string | null;
          ship_by: string | null;
          shipped_at: string | null;
          stage: string;
          store_name: string | null;
          tracking_code: string | null;
          tracking_state: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents?: number;
          channel?: string;
          channel_id?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          customer_name?: string | null;
          id?: string;
          label_source?: string | null;
          label_url?: string | null;
          order_ref: string;
          organization_id: string;
          package_type?: string | null;
          profit_cents?: number | null;
          request_data?: Json | null;
          return_outcome?: string | null;
          ship_by?: string | null;
          shipped_at?: string | null;
          stage?: string;
          store_name?: string | null;
          tracking_code?: string | null;
          tracking_state?: string | null;
          updated_at?: string;
        };
        Update: {
          amount_cents?: number;
          channel?: string;
          channel_id?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          customer_name?: string | null;
          id?: string;
          label_source?: string | null;
          label_url?: string | null;
          order_ref?: string;
          organization_id?: string;
          package_type?: string | null;
          profit_cents?: number | null;
          request_data?: Json | null;
          return_outcome?: string | null;
          ship_by?: string | null;
          shipped_at?: string | null;
          stage?: string;
          store_name?: string | null;
          tracking_code?: string | null;
          tracking_state?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_workflow_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "channel_summary";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_workflow_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_workflow_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      order_workflow_lines: {
        Row: {
          amount_cents: number;
          cancelled_units: number;
          child_id: string | null;
          color: string | null;
          created_at: string;
          final_pieces: number | null;
          id: string;
          image_url: string | null;
          line_ref: string | null;
          mother_id: string | null;
          order_qty: number;
          organization_id: string;
          pieces_per_offer: number;
          platform_code: string | null;
          product_name: string;
          size_label: string | null;
          sku: string | null;
          stock_recipe: Json | null;
          trader_id: string | null;
          unit_commission_cents: number | null;
          unit_cost_cents: number | null;
          unit_shipping_cents: number | null;
          units_held: number;
          units_returned: number;
          units_shipped: number;
          warehouse_location: string | null;
          workflow_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents?: number;
          cancelled_units?: number;
          child_id?: string | null;
          color?: string | null;
          created_at?: string;
          final_pieces?: never;
          id?: string;
          image_url?: string | null;
          line_ref?: string | null;
          mother_id?: string | null;
          order_qty: number;
          organization_id: string;
          pieces_per_offer?: number;
          platform_code?: string | null;
          product_name: string;
          size_label?: string | null;
          sku?: string | null;
          stock_recipe?: Json | null;
          trader_id?: string | null;
          unit_commission_cents?: number | null;
          unit_cost_cents?: number | null;
          unit_shipping_cents?: number | null;
          units_held?: number;
          units_returned?: number;
          units_shipped?: number;
          warehouse_location?: string | null;
          workflow_id: string;
        };
        Update: {
          amount_cents?: number;
          cancelled_units?: number;
          child_id?: string | null;
          color?: string | null;
          created_at?: string;
          final_pieces?: never;
          id?: string;
          image_url?: string | null;
          line_ref?: string | null;
          mother_id?: string | null;
          order_qty?: number;
          organization_id?: string;
          pieces_per_offer?: number;
          platform_code?: string | null;
          product_name?: string;
          size_label?: string | null;
          sku?: string | null;
          stock_recipe?: Json | null;
          trader_id?: string | null;
          unit_commission_cents?: number | null;
          unit_cost_cents?: number | null;
          unit_shipping_cents?: number | null;
          units_held?: number;
          units_returned?: number;
          units_shipped?: number;
          warehouse_location?: string | null;
          workflow_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_workflow_lines_child_id_fkey";
            columns: ["child_id"];
            isOneToOne: false;
            referencedRelation: "mother_child_offers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_workflow_lines_mother_id_fkey";
            columns: ["mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_workflow_lines_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_workflow_lines_trader_id_fkey";
            columns: ["trader_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_workflow_lines_workflow_id_fkey";
            columns: ["workflow_id"];
            isOneToOne: false;
            referencedRelation: "order_workflow";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          assigned_carrier: Database["public"]["Enums"]["carrier_code"] | null;
          cancelled_at: string | null;
          channel_id: string | null;
          created_at: string;
          created_by: string | null;
          external_ref: string | null;
          fulfilled_at: string | null;
          id: string;
          note: string | null;
          order_number: number;
          organization_id: string;
          queue_priority: number;
          ship_country: string | null;
          status: Database["public"]["Enums"]["order_status"];
          updated_at: string;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          assigned_carrier?: Database["public"]["Enums"]["carrier_code"] | null;
          cancelled_at?: string | null;
          channel_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          external_ref?: string | null;
          fulfilled_at?: string | null;
          id?: string;
          note?: string | null;
          order_number?: never;
          organization_id: string;
          queue_priority?: number;
          ship_country?: string | null;
          status?: Database["public"]["Enums"]["order_status"];
          updated_at?: string;
          warehouse_id: string;
        };
        Update: {
          assigned_carrier?: Database["public"]["Enums"]["carrier_code"] | null;
          cancelled_at?: string | null;
          channel_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          external_ref?: string | null;
          fulfilled_at?: string | null;
          id?: string;
          note?: string | null;
          order_number?: never;
          organization_id?: string;
          queue_priority?: number;
          ship_country?: string | null;
          status?: Database["public"]["Enums"]["order_status"];
          updated_at?: string;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "orders_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "channel_summary";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      org_audit_log: {
        Row: {
          action: string;
          actor: string;
          created_at: string;
          detail: string;
          id: number;
          organization_id: string;
          role: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor: string;
          created_at?: string;
          detail: string;
          id?: never;
          organization_id: string;
          role: string;
        };
        Update: {
          action?: string;
          actor?: string;
          created_at?: string;
          detail?: string;
          id?: never;
          organization_id?: string;
          role?: string;
        };
        Relationships: [
          {
            foreignKeyName: "org_audit_log_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_members: {
        Row: {
          created_at: string;
          last_seen_at: string | null;
          organization_id: string;
          role: Database["public"]["Enums"]["app_role"];
          staff_code: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          last_seen_at?: string | null;
          organization_id: string;
          role: Database["public"]["Enums"]["app_role"];
          staff_code?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          last_seen_at?: string | null;
          organization_id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          staff_code?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organizations: {
        Row: {
          address_line1: string | null;
          address_line2: string | null;
          bank_name: string | null;
          bic: string | null;
          city: string | null;
          contact_email: string | null;
          contact_phone: string | null;
          country: string;
          created_at: string;
          description: string | null;
          eori_number: string | null;
          iban: string | null;
          id: string;
          kvk_number: string | null;
          legal_name: string | null;
          logo_data: string | null;
          name: string;
          postal_code: string | null;
          slug: string;
          trade_name: string | null;
          updated_at: string;
          vat_number: string | null;
          website: string | null;
        };
        ComputedFields: never;
        Insert: {
          address_line1?: string | null;
          address_line2?: string | null;
          bank_name?: string | null;
          bic?: string | null;
          city?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          country?: string;
          created_at?: string;
          description?: string | null;
          eori_number?: string | null;
          iban?: string | null;
          id?: string;
          kvk_number?: string | null;
          legal_name?: string | null;
          logo_data?: string | null;
          name: string;
          postal_code?: string | null;
          slug: string;
          trade_name?: string | null;
          updated_at?: string;
          vat_number?: string | null;
          website?: string | null;
        };
        Update: {
          address_line1?: string | null;
          address_line2?: string | null;
          bank_name?: string | null;
          bic?: string | null;
          city?: string | null;
          contact_email?: string | null;
          contact_phone?: string | null;
          country?: string;
          created_at?: string;
          description?: string | null;
          eori_number?: string | null;
          iban?: string | null;
          id?: string;
          kvk_number?: string | null;
          legal_name?: string | null;
          logo_data?: string | null;
          name?: string;
          postal_code?: string | null;
          slug?: string;
          trade_name?: string | null;
          updated_at?: string;
          vat_number?: string | null;
          website?: string | null;
        };
        Relationships: [];
      };
      pick_list_lines: {
        Row: {
          component_id: string;
          id: string;
          location_id: string | null;
          order_id: string | null;
          organization_id: string;
          pick_list_id: string;
          quantity_packed: number;
          quantity_picked: number;
          quantity_required: number;
          scan_verified_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          id?: string;
          location_id?: string | null;
          order_id?: string | null;
          organization_id: string;
          pick_list_id: string;
          quantity_packed?: number;
          quantity_picked?: number;
          quantity_required: number;
          scan_verified_at?: string | null;
        };
        Update: {
          component_id?: string;
          id?: string;
          location_id?: string | null;
          order_id?: string | null;
          organization_id?: string;
          pick_list_id?: string;
          quantity_packed?: number;
          quantity_picked?: number;
          quantity_required?: number;
          scan_verified_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pick_list_lines_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pick_list_lines_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_component_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pick_list_lines_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_reorder_suggestions";
            referencedColumns: ["component_id"];
          },
          {
            foreignKeyName: "pick_list_lines_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "warehouse_locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pick_list_lines_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pick_list_lines_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pick_list_lines_pick_list_id_fkey";
            columns: ["pick_list_id"];
            isOneToOne: false;
            referencedRelation: "pick_lists";
            referencedColumns: ["id"];
          },
        ];
      };
      pick_lists: {
        Row: {
          assigned_to: string | null;
          created_at: string;
          id: string;
          organization_id: string;
          status: Database["public"]["Enums"]["pick_status"];
          updated_at: string;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          assigned_to?: string | null;
          created_at?: string;
          id?: string;
          organization_id: string;
          status?: Database["public"]["Enums"]["pick_status"];
          updated_at?: string;
          warehouse_id: string;
        };
        Update: {
          assigned_to?: string | null;
          created_at?: string;
          id?: string;
          organization_id?: string;
          status?: Database["public"]["Enums"]["pick_status"];
          updated_at?: string;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pick_lists_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pick_lists_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      pick_waves: {
        Row: {
          carrier: string;
          created_at: string;
          id: string;
          order_refs: string[];
          organization_id: string;
          state: string;
          wave: number;
        };
        ComputedFields: never;
        Insert: {
          carrier: string;
          created_at?: string;
          id?: string;
          order_refs?: string[];
          organization_id: string;
          state?: string;
          wave: number;
        };
        Update: {
          carrier?: string;
          created_at?: string;
          id?: string;
          order_refs?: string[];
          organization_id?: string;
          state?: string;
          wave?: number;
        };
        Relationships: [
          {
            foreignKeyName: "pick_waves_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      platform_settings: {
        Row: {
          backup_enabled: boolean;
          currency: string;
          language: string;
          last_inventory_export: string | null;
          notifications: boolean;
          organization_id: string;
          rate_date: string | null;
          reporting_rate: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          backup_enabled?: boolean;
          currency?: string;
          language?: string;
          last_inventory_export?: string | null;
          notifications?: boolean;
          organization_id: string;
          rate_date?: string | null;
          reporting_rate?: number | null;
          updated_at?: string;
        };
        Update: {
          backup_enabled?: boolean;
          currency?: string;
          language?: string;
          last_inventory_export?: string | null;
          notifications?: boolean;
          organization_id?: string;
          rate_date?: string | null;
          reporting_rate?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "platform_settings_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      product_attributes: {
        Row: {
          confirmed_by: string | null;
          created_at: string;
          id: string;
          key: string;
          organization_id: string;
          product_id: string;
          source: string;
          status: string;
          updated_at: string;
          value_numeric: number | null;
          value_text: string | null;
        };
        ComputedFields: never;
        Insert: {
          confirmed_by?: string | null;
          created_at?: string;
          id?: string;
          key: string;
          organization_id: string;
          product_id: string;
          source: string;
          status: string;
          updated_at?: string;
          value_numeric?: number | null;
          value_text?: string | null;
        };
        Update: {
          confirmed_by?: string | null;
          created_at?: string;
          id?: string;
          key?: string;
          organization_id?: string;
          product_id?: string;
          source?: string;
          status?: string;
          updated_at?: string;
          value_numeric?: number | null;
          value_text?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "product_attributes_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_attributes_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_attributes_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "v_product_availability";
            referencedColumns: ["id"];
          },
        ];
      };
      product_costs: {
        Row: {
          component_id: string;
          created_at: string;
          id: string;
          organization_id: string;
          source: string;
          unit_cost_cents: number;
          valid_from: string;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          created_at?: string;
          id?: string;
          organization_id: string;
          source?: string;
          unit_cost_cents: number;
          valid_from?: string;
        };
        Update: {
          component_id?: string;
          created_at?: string;
          id?: string;
          organization_id?: string;
          source?: string;
          unit_cost_cents?: number;
          valid_from?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_costs_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_costs_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_component_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_costs_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_reorder_suggestions";
            referencedColumns: ["component_id"];
          },
          {
            foreignKeyName: "product_costs_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      product_families: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          organization_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          organization_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          organization_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_families_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      product_review_decisions: {
        Row: {
          created_at: string;
          created_by: string | null;
          decision: string;
          id: string;
          kind: string;
          organization_id: string;
          product_ids: string[];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          decision: string;
          id?: string;
          kind: string;
          organization_id: string;
          product_ids: string[];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          decision?: string;
          id?: string;
          kind?: string;
          organization_id?: string;
          product_ids?: string[];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_review_decisions_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          active: boolean;
          archived_at: string | null;
          created_at: string;
          ean: string | null;
          family_id: string | null;
          family_key: string | null;
          id: string;
          image_url: string | null;
          is_demo: boolean;
          master_reference: string | null;
          name: string;
          name_overridden: boolean;
          organization_id: string;
          primary_listing_id: string | null;
          product_type: Database["public"]["Enums"]["product_type"];
          relationship_status: string;
          relationship_type: string | null;
          sku: string;
          stock_component_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          archived_at?: string | null;
          created_at?: string;
          ean?: string | null;
          family_id?: string | null;
          family_key?: string | null;
          id?: string;
          image_url?: string | null;
          is_demo?: boolean;
          master_reference?: string | null;
          name: string;
          name_overridden?: boolean;
          organization_id: string;
          primary_listing_id?: string | null;
          product_type?: Database["public"]["Enums"]["product_type"];
          relationship_status?: string;
          relationship_type?: string | null;
          sku: string;
          stock_component_id?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          archived_at?: string | null;
          created_at?: string;
          ean?: string | null;
          family_id?: string | null;
          family_key?: string | null;
          id?: string;
          image_url?: string | null;
          is_demo?: boolean;
          master_reference?: string | null;
          name?: string;
          name_overridden?: boolean;
          organization_id?: string;
          primary_listing_id?: string | null;
          product_type?: Database["public"]["Enums"]["product_type"];
          relationship_status?: string;
          relationship_type?: string | null;
          sku?: string;
          stock_component_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_family_id_fkey";
            columns: ["family_id"];
            isOneToOne: false;
            referencedRelation: "product_families";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_primary_listing_id_fkey";
            columns: ["primary_listing_id"];
            isOneToOne: false;
            referencedRelation: "channel_listings";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_primary_listing_id_fkey";
            columns: ["primary_listing_id"];
            isOneToOne: false;
            referencedRelation: "v_listing_sync";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_stock_component_id_fkey";
            columns: ["stock_component_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_stock_component_id_fkey";
            columns: ["stock_component_id"];
            isOneToOne: false;
            referencedRelation: "v_component_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_stock_component_id_fkey";
            columns: ["stock_component_id"];
            isOneToOne: false;
            referencedRelation: "v_reorder_suggestions";
            referencedColumns: ["component_id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string | null;
          email: string | null;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_name?: string | null;
          email?: string | null;
          id: string;
        };
        Update: {
          created_at?: string;
          display_name?: string | null;
          email?: string | null;
          id?: string;
        };
        Relationships: [];
      };
      purchase_order_lines: {
        Row: {
          component_id: string;
          id: string;
          organization_id: string;
          purchase_order_id: string;
          quantity_ordered: number;
          quantity_received: number;
          unit_cost_cents: number | null;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          id?: string;
          organization_id: string;
          purchase_order_id: string;
          quantity_ordered: number;
          quantity_received?: number;
          unit_cost_cents?: number | null;
        };
        Update: {
          component_id?: string;
          id?: string;
          organization_id?: string;
          purchase_order_id?: string;
          quantity_ordered?: number;
          quantity_received?: number;
          unit_cost_cents?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_order_lines_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_order_lines_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_component_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_order_lines_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_reorder_suggestions";
            referencedColumns: ["component_id"];
          },
          {
            foreignKeyName: "purchase_order_lines_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_order_lines_purchase_order_id_fkey";
            columns: ["purchase_order_id"];
            isOneToOne: false;
            referencedRelation: "purchase_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_orders: {
        Row: {
          created_at: string;
          created_by: string | null;
          currency: string;
          emailed_at: string | null;
          expected_at: string | null;
          id: string;
          mother_id: string | null;
          organization_id: string;
          quantity: number | null;
          reference: string | null;
          status: Database["public"]["Enums"]["po_status"];
          supplier_id: string;
          unit_price_cents: number | null;
          updated_at: string;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          emailed_at?: string | null;
          expected_at?: string | null;
          id?: string;
          mother_id?: string | null;
          organization_id: string;
          quantity?: number | null;
          reference?: string | null;
          status?: Database["public"]["Enums"]["po_status"];
          supplier_id: string;
          unit_price_cents?: number | null;
          updated_at?: string;
          warehouse_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          emailed_at?: string | null;
          expected_at?: string | null;
          id?: string;
          mother_id?: string | null;
          organization_id?: string;
          quantity?: number | null;
          reference?: string | null;
          status?: Database["public"]["Enums"]["po_status"];
          supplier_id?: string;
          unit_price_cents?: number | null;
          updated_at?: string;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_orders_mother_id_fkey";
            columns: ["mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      repricer_decisions: {
        Row: {
          action: string;
          child_offer_id: string | null;
          created_at: string;
          current_cents: number | null;
          dry_run: boolean;
          ean: string;
          floor_cents: number | null;
          id: number;
          organization_id: string;
          proposed_cents: number | null;
          reason: string;
          seller_account: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          child_offer_id?: string | null;
          created_at?: string;
          current_cents?: number | null;
          dry_run?: boolean;
          ean: string;
          floor_cents?: number | null;
          id?: never;
          organization_id: string;
          proposed_cents?: number | null;
          reason: string;
          seller_account: string;
        };
        Update: {
          action?: string;
          child_offer_id?: string | null;
          created_at?: string;
          current_cents?: number | null;
          dry_run?: boolean;
          ean?: string;
          floor_cents?: number | null;
          id?: never;
          organization_id?: string;
          proposed_cents?: number | null;
          reason?: string;
          seller_account?: string;
        };
        Relationships: [
          {
            foreignKeyName: "repricer_decisions_child_offer_id_fkey";
            columns: ["child_offer_id"];
            isOneToOne: false;
            referencedRelation: "mother_child_offers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "repricer_decisions_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      retail_invoice_requests: {
        Row: {
          channel_id: string;
          observed_at: string;
          order_reference: string;
          organization_id: string;
          shipment_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          channel_id: string;
          observed_at?: string;
          order_reference: string;
          organization_id: string;
          shipment_id: string;
          status: string;
        };
        Update: {
          channel_id?: string;
          observed_at?: string;
          order_reference?: string;
          organization_id?: string;
          shipment_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "retail_invoice_requests_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "channel_summary";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "retail_invoice_requests_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "retail_invoice_requests_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      return_cases: {
        Row: {
          bol_order_id: string;
          created_at: string;
          disposition: string | null;
          ean: string;
          id: string;
          label_simulated: boolean;
          label_tracking: string | null;
          mother_restocked: boolean;
          organization_id: string;
          reason: string | null;
          refund_state: string;
          seller_account: string;
          state: string;
          units: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bol_order_id: string;
          created_at?: string;
          disposition?: string | null;
          ean: string;
          id?: string;
          label_simulated?: boolean;
          label_tracking?: string | null;
          mother_restocked?: boolean;
          organization_id: string;
          reason?: string | null;
          refund_state?: string;
          seller_account: string;
          state?: string;
          units: number;
          updated_at?: string;
        };
        Update: {
          bol_order_id?: string;
          created_at?: string;
          disposition?: string | null;
          ean?: string;
          id?: string;
          label_simulated?: boolean;
          label_tracking?: string | null;
          mother_restocked?: boolean;
          organization_id?: string;
          reason?: string | null;
          refund_state?: string;
          seller_account?: string;
          state?: string;
          units?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "return_cases_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      return_inspections: {
        Row: {
          actor: string;
          created_at: string;
          id: string;
          organization_id: string;
          outcome: string;
          quantity: number;
          record_id: string;
          return_item: string;
          workflow_line_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor?: string;
          created_at?: string;
          id?: string;
          organization_id: string;
          outcome: string;
          quantity: number;
          record_id: string;
          return_item: string;
          workflow_line_id: string;
        };
        Update: {
          actor?: string;
          created_at?: string;
          id?: string;
          organization_id?: string;
          outcome?: string;
          quantity?: number;
          record_id?: string;
          return_item?: string;
          workflow_line_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "return_inspections_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "return_inspections_record_id_fkey";
            columns: ["record_id"];
            isOneToOne: false;
            referencedRelation: "bol_readonly_records";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "return_inspections_workflow_line_id_fkey";
            columns: ["workflow_line_id"];
            isOneToOne: false;
            referencedRelation: "order_workflow_lines";
            referencedColumns: ["id"];
          },
        ];
      };
      return_lines: {
        Row: {
          component_id: string;
          condition: string | null;
          disposition: Database["public"]["Enums"]["return_disposition"] | null;
          id: string;
          organization_id: string;
          quantity: number;
          restock_location_id: string | null;
          return_id: string;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          condition?: string | null;
          disposition?: Database["public"]["Enums"]["return_disposition"] | null;
          id?: string;
          organization_id: string;
          quantity: number;
          restock_location_id?: string | null;
          return_id: string;
        };
        Update: {
          component_id?: string;
          condition?: string | null;
          disposition?: Database["public"]["Enums"]["return_disposition"] | null;
          id?: string;
          organization_id?: string;
          quantity?: number;
          restock_location_id?: string | null;
          return_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "return_lines_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "return_lines_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_component_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "return_lines_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_reorder_suggestions";
            referencedColumns: ["component_id"];
          },
          {
            foreignKeyName: "return_lines_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "return_lines_restock_location_id_fkey";
            columns: ["restock_location_id"];
            isOneToOne: false;
            referencedRelation: "warehouse_locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "return_lines_return_id_fkey";
            columns: ["return_id"];
            isOneToOne: false;
            referencedRelation: "returns";
            referencedColumns: ["id"];
          },
        ];
      };
      returns: {
        Row: {
          created_at: string;
          id: string;
          order_id: string | null;
          organization_id: string;
          reason: string | null;
          refund_cents: number | null;
          refund_state: string;
          status: Database["public"]["Enums"]["return_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          order_id?: string | null;
          organization_id: string;
          reason?: string | null;
          refund_cents?: number | null;
          refund_state?: string;
          status?: Database["public"]["Enums"]["return_status"];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          order_id?: string | null;
          organization_id?: string;
          reason?: string | null;
          refund_cents?: number | null;
          refund_state?: string;
          status?: Database["public"]["Enums"]["return_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "returns_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "returns_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      sales_channel_children: {
        Row: {
          category: string | null;
          channel: string;
          created_at: string;
          ean: string;
          fulfilment_path: string | null;
          id: string;
          listing_image_url: string | null;
          listing_name: string | null;
          mother_reference: string;
          organization_id: string;
          price_cents: number | null;
          recipe: NonNullable<Json>;
          reel_ref: string | null;
          seller_account: string;
          store_slug: string | null;
        };
        ComputedFields: never;
        Insert: {
          category?: string | null;
          channel: string;
          created_at?: string;
          ean: string;
          fulfilment_path?: string | null;
          id?: string;
          listing_image_url?: string | null;
          listing_name?: string | null;
          mother_reference: string;
          organization_id: string;
          price_cents?: number | null;
          recipe: NonNullable<Json>;
          reel_ref?: string | null;
          seller_account: string;
          store_slug?: string | null;
        };
        Update: {
          category?: string | null;
          channel?: string;
          created_at?: string;
          ean?: string;
          fulfilment_path?: string | null;
          id?: string;
          listing_image_url?: string | null;
          listing_name?: string | null;
          mother_reference?: string;
          organization_id?: string;
          price_cents?: number | null;
          recipe?: NonNullable<Json>;
          reel_ref?: string | null;
          seller_account?: string;
          store_slug?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sales_channel_children_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      sales_channels: {
        Row: {
          account_label: string | null;
          active: boolean;
          address_line1: string | null;
          address_line2: string | null;
          auto_sync_enabled: boolean;
          bank_name: string | null;
          bic: string | null;
          city: string | null;
          code: string;
          company: NonNullable<Json>;
          config: NonNullable<Json>;
          contact_email: string | null;
          contact_phone: string | null;
          country: string | null;
          created_at: string;
          eori_number: string | null;
          external_account_ref: string | null;
          iban: string | null;
          id: string;
          inventory_from: string;
          is_demo: boolean;
          kvk_number: string | null;
          last_auto_sync_at: string | null;
          last_order_sync_at: string | null;
          last_product_sync_at: string | null;
          last_sync_at: string | null;
          last_sync_message: string | null;
          legal_name: string | null;
          live_write_enabled: boolean;
          logo_data: string | null;
          name: string;
          next_sync_at: string | null;
          official_email: string | null;
          onboarding_state: string;
          organization_id: string;
          postal_code: string | null;
          provider: string;
          retailer_id: string | null;
          retailer_info: Json | null;
          retailer_name: string | null;
          retailer_synced_at: string | null;
          returns_address: string | null;
          setup_version: number;
          status: string;
          stock_buffer: number;
          stock_cap: number | null;
          store_description: string | null;
          store_name: string | null;
          supervisor_id: string | null;
          sync_error: string | null;
          sync_failures: number;
          sync_interval_minutes: number;
          sync_locked_until: string | null;
          sync_run_id: string | null;
          sync_sources: NonNullable<Json>;
          sync_status: string;
          trade_name: string | null;
          updated_at: string;
          vat_number: string | null;
          website: string | null;
        };
        ComputedFields: never;
        Insert: {
          account_label?: string | null;
          active?: boolean;
          address_line1?: string | null;
          address_line2?: string | null;
          auto_sync_enabled?: boolean;
          bank_name?: string | null;
          bic?: string | null;
          city?: string | null;
          code: string;
          company?: NonNullable<Json>;
          config?: NonNullable<Json>;
          contact_email?: string | null;
          contact_phone?: string | null;
          country?: string | null;
          created_at?: string;
          eori_number?: string | null;
          external_account_ref?: string | null;
          iban?: string | null;
          id?: string;
          inventory_from?: string;
          is_demo?: boolean;
          kvk_number?: string | null;
          last_auto_sync_at?: string | null;
          last_order_sync_at?: string | null;
          last_product_sync_at?: string | null;
          last_sync_at?: string | null;
          last_sync_message?: string | null;
          legal_name?: string | null;
          live_write_enabled?: boolean;
          logo_data?: string | null;
          name: string;
          next_sync_at?: string | null;
          official_email?: string | null;
          onboarding_state?: string;
          organization_id: string;
          postal_code?: string | null;
          provider?: string;
          retailer_id?: string | null;
          retailer_info?: Json | null;
          retailer_name?: string | null;
          retailer_synced_at?: string | null;
          returns_address?: string | null;
          setup_version?: number;
          status?: string;
          stock_buffer?: number;
          stock_cap?: number | null;
          store_description?: string | null;
          store_name?: string | null;
          supervisor_id?: string | null;
          sync_error?: string | null;
          sync_failures?: number;
          sync_interval_minutes?: number;
          sync_locked_until?: string | null;
          sync_run_id?: string | null;
          sync_sources?: NonNullable<Json>;
          sync_status?: string;
          trade_name?: string | null;
          updated_at?: string;
          vat_number?: string | null;
          website?: string | null;
        };
        Update: {
          account_label?: string | null;
          active?: boolean;
          address_line1?: string | null;
          address_line2?: string | null;
          auto_sync_enabled?: boolean;
          bank_name?: string | null;
          bic?: string | null;
          city?: string | null;
          code?: string;
          company?: NonNullable<Json>;
          config?: NonNullable<Json>;
          contact_email?: string | null;
          contact_phone?: string | null;
          country?: string | null;
          created_at?: string;
          eori_number?: string | null;
          external_account_ref?: string | null;
          iban?: string | null;
          id?: string;
          inventory_from?: string;
          is_demo?: boolean;
          kvk_number?: string | null;
          last_auto_sync_at?: string | null;
          last_order_sync_at?: string | null;
          last_product_sync_at?: string | null;
          last_sync_at?: string | null;
          last_sync_message?: string | null;
          legal_name?: string | null;
          live_write_enabled?: boolean;
          logo_data?: string | null;
          name?: string;
          next_sync_at?: string | null;
          official_email?: string | null;
          onboarding_state?: string;
          organization_id?: string;
          postal_code?: string | null;
          provider?: string;
          retailer_id?: string | null;
          retailer_info?: Json | null;
          retailer_name?: string | null;
          retailer_synced_at?: string | null;
          returns_address?: string | null;
          setup_version?: number;
          status?: string;
          stock_buffer?: number;
          stock_cap?: number | null;
          store_description?: string | null;
          store_name?: string | null;
          supervisor_id?: string | null;
          sync_error?: string | null;
          sync_failures?: number;
          sync_interval_minutes?: number;
          sync_locked_until?: string | null;
          sync_run_id?: string | null;
          sync_sources?: NonNullable<Json>;
          sync_status?: string;
          trade_name?: string | null;
          updated_at?: string;
          vat_number?: string | null;
          website?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sales_channels_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      scarcity_allocations: {
        Row: {
          allocated_pieces: number;
          created_at: string;
          cycle: number;
          guaranteed_reserve: number;
          id: number;
          mother_id: string;
          organization_id: string;
          policy: string;
          seller_account: string;
        };
        ComputedFields: never;
        Insert: {
          allocated_pieces: number;
          created_at?: string;
          cycle: number;
          guaranteed_reserve?: number;
          id?: never;
          mother_id: string;
          organization_id: string;
          policy?: string;
          seller_account: string;
        };
        Update: {
          allocated_pieces?: number;
          created_at?: string;
          cycle?: number;
          guaranteed_reserve?: number;
          id?: never;
          mother_id?: string;
          organization_id?: string;
          policy?: string;
          seller_account?: string;
        };
        Relationships: [
          {
            foreignKeyName: "scarcity_allocations_mother_id_fkey";
            columns: ["mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "scarcity_allocations_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      section_permissions: {
        Row: {
          allowed: boolean;
          created_at: string;
          granted_by: string | null;
          organization_id: string;
          section: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          allowed?: boolean;
          created_at?: string;
          granted_by?: string | null;
          organization_id: string;
          section: string;
          user_id: string;
        };
        Update: {
          allowed?: boolean;
          created_at?: string;
          granted_by?: string | null;
          organization_id?: string;
          section?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "section_permissions_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      seller_documents: {
        Row: {
          amount_cents: number;
          channel_id: string | null;
          created_at: string;
          document_language: string;
          document_no: string;
          draft: boolean;
          event_key: string;
          id: string;
          items: NonNullable<Json>;
          kind: string;
          order_reference: string;
          organization_id: string;
          original_id: string | null;
          seller: NonNullable<Json>;
          source_key: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          channel_id?: string | null;
          created_at?: string;
          document_language?: string;
          document_no: string;
          draft: boolean;
          event_key: string;
          id?: string;
          items: NonNullable<Json>;
          kind: string;
          order_reference: string;
          organization_id: string;
          original_id?: string | null;
          seller: NonNullable<Json>;
          source_key: string;
        };
        Update: {
          amount_cents?: number;
          channel_id?: string | null;
          created_at?: string;
          document_language?: string;
          document_no?: string;
          draft?: boolean;
          event_key?: string;
          id?: string;
          items?: NonNullable<Json>;
          kind?: string;
          order_reference?: string;
          organization_id?: string;
          original_id?: string | null;
          seller?: NonNullable<Json>;
          source_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: "seller_documents_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "channel_summary";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "seller_documents_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "seller_documents_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "seller_documents_original_id_fkey";
            columns: ["original_id"];
            isOneToOne: false;
            referencedRelation: "seller_documents";
            referencedColumns: ["id"];
          },
        ];
      };
      service_tickets: {
        Row: {
          bol_order_id: string;
          created_at: string;
          id: string;
          organization_id: string;
          seller_account: string;
          sla_hours: number;
          state: string;
          subject: string;
        };
        ComputedFields: never;
        Insert: {
          bol_order_id: string;
          created_at?: string;
          id?: string;
          organization_id: string;
          seller_account: string;
          sla_hours?: number;
          state?: string;
          subject: string;
        };
        Update: {
          bol_order_id?: string;
          created_at?: string;
          id?: string;
          organization_id?: string;
          seller_account?: string;
          sla_hours?: number;
          state?: string;
          subject?: string;
        };
        Relationships: [
          {
            foreignKeyName: "service_tickets_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      shipments: {
        Row: {
          carrier: Database["public"]["Enums"]["carrier_code"];
          created_at: string;
          id: string;
          idempotency_key: string;
          label_url: string | null;
          order_id: string;
          organization_id: string;
          provider: string;
          provider_ref: string | null;
          service: string | null;
          status: Database["public"]["Enums"]["shipment_status"];
          tracking_code: string | null;
          updated_at: string;
          weight_grams: number | null;
        };
        ComputedFields: never;
        Insert: {
          carrier?: Database["public"]["Enums"]["carrier_code"];
          created_at?: string;
          id?: string;
          idempotency_key: string;
          label_url?: string | null;
          order_id: string;
          organization_id: string;
          provider?: string;
          provider_ref?: string | null;
          service?: string | null;
          status?: Database["public"]["Enums"]["shipment_status"];
          tracking_code?: string | null;
          updated_at?: string;
          weight_grams?: number | null;
        };
        Update: {
          carrier?: Database["public"]["Enums"]["carrier_code"];
          created_at?: string;
          id?: string;
          idempotency_key?: string;
          label_url?: string | null;
          order_id?: string;
          organization_id?: string;
          provider?: string;
          provider_ref?: string | null;
          service?: string | null;
          status?: Database["public"]["Enums"]["shipment_status"];
          tracking_code?: string | null;
          updated_at?: string;
          weight_grams?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "shipments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shipments_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_movements: {
        Row: {
          component_id: string;
          created_at: string;
          id: number;
          movement_type: Database["public"]["Enums"]["movement_type"];
          order_id: string | null;
          organization_id: string;
          physical_after: number;
          physical_delta: number;
          reason: string | null;
          reference: string | null;
          reserved_after: number;
          reserved_delta: number;
          user_id: string | null;
          warehouse_id: string;
        };
        ComputedFields: never;
        Insert: {
          component_id: string;
          created_at?: string;
          id?: never;
          movement_type: Database["public"]["Enums"]["movement_type"];
          order_id?: string | null;
          organization_id: string;
          physical_after: number;
          physical_delta?: number;
          reason?: string | null;
          reference?: string | null;
          reserved_after: number;
          reserved_delta?: number;
          user_id?: string | null;
          warehouse_id: string;
        };
        Update: {
          component_id?: string;
          created_at?: string;
          id?: never;
          movement_type?: Database["public"]["Enums"]["movement_type"];
          order_id?: string | null;
          organization_id?: string;
          physical_after?: number;
          physical_delta?: number;
          reason?: string | null;
          reference?: string | null;
          reserved_after?: number;
          reserved_delta?: number;
          user_id?: string | null;
          warehouse_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_movements_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_component_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_reorder_suggestions";
            referencedColumns: ["component_id"];
          },
          {
            foreignKeyName: "stock_movements_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_transfers: {
        Row: {
          created_at: string;
          eta_days: number;
          from_location: string;
          id: string;
          mother_id: string;
          organization_id: string;
          pieces: number;
          state: string;
          to_location: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          eta_days?: number;
          from_location: string;
          id?: string;
          mother_id: string;
          organization_id: string;
          pieces: number;
          state?: string;
          to_location: string;
        };
        Update: {
          created_at?: string;
          eta_days?: number;
          from_location?: string;
          id?: string;
          mother_id?: string;
          organization_id?: string;
          pieces?: number;
          state?: string;
          to_location?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_transfers_mother_id_fkey";
            columns: ["mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_transfers_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      store_activity: {
        Row: {
          actor: string | null;
          channel_id: string | null;
          created_at: string;
          event: string;
          id: number;
          organization_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor?: string | null;
          channel_id?: string | null;
          created_at?: string;
          event: string;
          id?: never;
          organization_id: string;
        };
        Update: {
          actor?: string | null;
          channel_id?: string | null;
          created_at?: string;
          event?: string;
          id?: never;
          organization_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "store_activity_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "channel_summary";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "store_activity_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "store_activity_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      supplier_attachments: {
        Row: {
          data_url: string;
          invoice_id: string;
          organization_id: string;
        };
        ComputedFields: never;
        Insert: {
          data_url: string;
          invoice_id: string;
          organization_id: string;
        };
        Update: {
          data_url?: string;
          invoice_id?: string;
          organization_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "supplier_attachments_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: true;
            referencedRelation: "supplier_invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_attachments_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      supplier_invoices: {
        Row: {
          created_at: string;
          due_date: string | null;
          file_name: string | null;
          id: string;
          invoice_number: string;
          lines: NonNullable<Json>;
          organization_id: string;
          paid_cents: number;
          purchase_id: string | null;
          received_at: string | null;
          recorded_by: string | null;
          source: string;
          supplier_id: string;
          total_cents: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          due_date?: string | null;
          file_name?: string | null;
          id?: string;
          invoice_number: string;
          lines?: NonNullable<Json>;
          organization_id: string;
          paid_cents?: number;
          purchase_id?: string | null;
          received_at?: string | null;
          recorded_by?: string | null;
          source?: string;
          supplier_id: string;
          total_cents?: number;
        };
        Update: {
          created_at?: string;
          due_date?: string | null;
          file_name?: string | null;
          id?: string;
          invoice_number?: string;
          lines?: NonNullable<Json>;
          organization_id?: string;
          paid_cents?: number;
          purchase_id?: string | null;
          received_at?: string | null;
          recorded_by?: string | null;
          source?: string;
          supplier_id?: string;
          total_cents?: number;
        };
        Relationships: [
          {
            foreignKeyName: "supplier_invoices_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_invoices_purchase_id_fkey";
            columns: ["purchase_id"];
            isOneToOne: false;
            referencedRelation: "purchase_orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_invoices_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      supplier_payments: {
        Row: {
          amount_cents: number;
          created_at: string;
          id: string;
          invoice_id: string | null;
          note: string | null;
          organization_id: string;
          paid_at: string;
          supplier_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          created_at?: string;
          id?: string;
          invoice_id?: string | null;
          note?: string | null;
          organization_id: string;
          paid_at?: string;
          supplier_id: string;
        };
        Update: {
          amount_cents?: number;
          created_at?: string;
          id?: string;
          invoice_id?: string | null;
          note?: string | null;
          organization_id?: string;
          paid_at?: string;
          supplier_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "supplier_payments_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "supplier_invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_payments_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_payments_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      supplier_product_prices: {
        Row: {
          created_at: string;
          id: string;
          invoice_id: string | null;
          mother_id: string;
          organization_id: string;
          quantity: number;
          recorded_by: string | null;
          shipping_type: string | null;
          stocked_at: string | null;
          supplier_id: string;
          unit_price_cents: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          invoice_id?: string | null;
          mother_id: string;
          organization_id: string;
          quantity?: number;
          recorded_by?: string | null;
          shipping_type?: string | null;
          stocked_at?: string | null;
          supplier_id: string;
          unit_price_cents: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          invoice_id?: string | null;
          mother_id?: string;
          organization_id?: string;
          quantity?: number;
          recorded_by?: string | null;
          shipping_type?: string | null;
          stocked_at?: string | null;
          supplier_id?: string;
          unit_price_cents?: number;
        };
        Relationships: [
          {
            foreignKeyName: "supplier_product_prices_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "supplier_invoices";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_product_prices_mother_id_fkey";
            columns: ["mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_product_prices_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_product_prices_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      supplier_scorecards: {
        Row: {
          created_at: string;
          defect_pct: number;
          id: string;
          on_time_pct: number;
          orders: number;
          organization_id: string;
          supplier: string;
          total_score: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          defect_pct?: number;
          id?: string;
          on_time_pct?: number;
          orders?: number;
          organization_id: string;
          supplier: string;
          total_score?: number;
        };
        Update: {
          created_at?: string;
          defect_pct?: number;
          id?: string;
          on_time_pct?: number;
          orders?: number;
          organization_id?: string;
          supplier?: string;
          total_score?: number;
        };
        Relationships: [
          {
            foreignKeyName: "supplier_scorecards_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      suppliers: {
        Row: {
          active: boolean;
          address: string | null;
          category: string | null;
          city: string | null;
          code: number;
          contact_name: string | null;
          country: string | null;
          created_at: string;
          email: string | null;
          id: string;
          lead_time_days: number | null;
          name: string;
          organization_id: string;
          payment_terms: string | null;
          phone: string | null;
          vat_number: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          address?: string | null;
          category?: string | null;
          city?: string | null;
          code?: never;
          contact_name?: string | null;
          country?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          lead_time_days?: number | null;
          name: string;
          organization_id: string;
          payment_terms?: string | null;
          phone?: string | null;
          vat_number?: string | null;
        };
        Update: {
          active?: boolean;
          address?: string | null;
          category?: string | null;
          city?: string | null;
          code?: never;
          contact_name?: string | null;
          country?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          lead_time_days?: number | null;
          name?: string;
          organization_id?: string;
          payment_terms?: string | null;
          phone?: string | null;
          vat_number?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "suppliers_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      vat_invoices: {
        Row: {
          country: string;
          created_at: string;
          gross_cents: number;
          id: string;
          net_cents: number;
          number: string;
          organization_id: string;
          oss: boolean;
          seller_account: string;
          vat_cents: number;
        };
        ComputedFields: never;
        Insert: {
          country: string;
          created_at?: string;
          gross_cents: number;
          id?: string;
          net_cents: number;
          number: string;
          organization_id: string;
          oss?: boolean;
          seller_account: string;
          vat_cents: number;
        };
        Update: {
          country?: string;
          created_at?: string;
          gross_cents?: number;
          id?: string;
          net_cents?: number;
          number?: string;
          organization_id?: string;
          oss?: boolean;
          seller_account?: string;
          vat_cents?: number;
        };
        Relationships: [
          {
            foreignKeyName: "vat_invoices_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      warehouse_counts: {
        Row: {
          actor_id: string | null;
          barcode: string | null;
          counted_qty: number;
          created_at: string;
          id: string;
          location_code: string | null;
          mother_id: string | null;
          organization_id: string;
          reason: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          state: string;
          stock_version: string | null;
          system_qty: number | null;
          variance: number | null;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          barcode?: string | null;
          counted_qty: number;
          created_at?: string;
          id?: string;
          location_code?: string | null;
          mother_id?: string | null;
          organization_id: string;
          reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          state?: string;
          stock_version?: string | null;
          system_qty?: number | null;
          variance?: never;
        };
        Update: {
          actor_id?: string | null;
          barcode?: string | null;
          counted_qty?: number;
          created_at?: string;
          id?: string;
          location_code?: string | null;
          mother_id?: string | null;
          organization_id?: string;
          reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          state?: string;
          stock_version?: string | null;
          system_qty?: number | null;
          variance?: never;
        };
        Relationships: [
          {
            foreignKeyName: "warehouse_counts_mother_id_fkey";
            columns: ["mother_id"];
            isOneToOne: false;
            referencedRelation: "mother_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "warehouse_counts_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      warehouse_locations: {
        Row: {
          active: boolean;
          barcode: string | null;
          code: string;
          cold: boolean;
          created_at: string;
          id: string;
          kind: Database["public"]["Enums"]["location_kind"];
          name: string | null;
          organization_id: string;
          parent_id: string | null;
          rack: string | null;
          updated_at: string;
          warehouse_id: string;
          zone: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          barcode?: string | null;
          code: string;
          cold?: boolean;
          created_at?: string;
          id?: string;
          kind?: Database["public"]["Enums"]["location_kind"];
          name?: string | null;
          organization_id: string;
          parent_id?: string | null;
          rack?: string | null;
          updated_at?: string;
          warehouse_id: string;
          zone?: string | null;
        };
        Update: {
          active?: boolean;
          barcode?: string | null;
          code?: string;
          cold?: boolean;
          created_at?: string;
          id?: string;
          kind?: Database["public"]["Enums"]["location_kind"];
          name?: string | null;
          organization_id?: string;
          parent_id?: string | null;
          rack?: string | null;
          updated_at?: string;
          warehouse_id?: string;
          zone?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "warehouse_locations_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "warehouse_locations_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "warehouse_locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "warehouse_locations_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
      warehouses: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          id: string;
          is_default: boolean;
          name: string;
          organization_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          name: string;
          organization_id: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          name?: string;
          organization_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "warehouses_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      webhook_outbox: {
        Row: {
          created_at: string;
          delivered: boolean;
          event_type: string;
          id: number;
          organization_id: string;
          payload: NonNullable<Json>;
          simulated: boolean;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          delivered?: boolean;
          event_type: string;
          id?: never;
          organization_id: string;
          payload?: NonNullable<Json>;
          simulated?: boolean;
        };
        Update: {
          created_at?: string;
          delivered?: boolean;
          event_type?: string;
          id?: never;
          organization_id?: string;
          payload?: NonNullable<Json>;
          simulated?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "webhook_outbox_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      channel_summary: {
        Row: {
          account_label: string | null;
          active: boolean | null;
          id: string | null;
          is_demo: boolean | null;
          last_auto_sync_at: string | null;
          last_order_sync_at: string | null;
          name: string | null;
          organization_id: string | null;
          provider: string | null;
          status: string | null;
          store_name: string | null;
          sync_error: string | null;
          sync_sources: Json | null;
          sync_status: string | null;
        };
        ComputedFields: never;
        Insert: {
          account_label?: string | null;
          active?: boolean | null;
          id?: string | null;
          is_demo?: boolean | null;
          last_auto_sync_at?: string | null;
          last_order_sync_at?: string | null;
          name?: string | null;
          organization_id?: string | null;
          provider?: string | null;
          status?: string | null;
          store_name?: string | null;
          sync_error?: never;
          sync_sources?: Json | null;
          sync_status?: string | null;
        };
        Update: {
          account_label?: string | null;
          active?: boolean | null;
          id?: string | null;
          is_demo?: boolean | null;
          last_auto_sync_at?: string | null;
          last_order_sync_at?: string | null;
          name?: string | null;
          organization_id?: string | null;
          provider?: string | null;
          status?: string | null;
          store_name?: string | null;
          sync_error?: never;
          sync_sources?: Json | null;
          sync_status?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sales_channels_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      chat_contacts: {
        Row: {
          last_seen_at: string | null;
          name: string | null;
          organization_id: string | null;
          role: Database["public"]["Enums"]["app_role"] | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      chat_inbox: {
        Row: {
          body: string | null;
          created_at: string | null;
          id: string | null;
          kind: string | null;
          last_at: string | null;
          organization_id: string | null;
          pinned_id: string | null;
          seq: number | null;
          system_topic: string | null;
          title: string | null;
          unread: number | null;
          user_a: string | null;
          user_b: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "chat_threads_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_threads_pinned_id_fkey";
            columns: ["pinned_id"];
            isOneToOne: false;
            referencedRelation: "chat_messages";
            referencedColumns: ["id"];
          },
        ];
      };
      company_directory: {
        Row: {
          assignment_pending: boolean | null;
          created_at: string | null;
          disabled: boolean | null;
          display_name: string | null;
          email: string | null;
          last_seen_at: string | null;
          organization_id: string | null;
          role: Database["public"]["Enums"]["app_role"] | null;
          sections: string[] | null;
          staff_code: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      display_preferences: {
        Row: {
          currency: string | null;
          language: string | null;
          notifications: boolean | null;
          organization_id: string | null;
          rate_date: string | null;
          reporting_rate: number | null;
        };
        ComputedFields: never;
        Insert: {
          currency?: string | null;
          language?: string | null;
          notifications?: boolean | null;
          organization_id?: string | null;
          rate_date?: string | null;
          reporting_rate?: number | null;
        };
        Update: {
          currency?: string | null;
          language?: string | null;
          notifications?: boolean | null;
          organization_id?: string | null;
          rate_date?: string | null;
          reporting_rate?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "platform_settings_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: true;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      member_activity: {
        Row: {
          action: string | null;
          actor: string | null;
          created_at: string | null;
          entity: string | null;
          entity_id: string | null;
          id: string | null;
          organization_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action?: string | null;
          actor?: string | null;
          created_at?: string | null;
          entity?: string | null;
          entity_id?: string | null;
          id?: never;
          organization_id?: string | null;
        };
        Update: {
          action?: string | null;
          actor?: string | null;
          created_at?: string | null;
          entity?: string | null;
          entity_id?: string | null;
          id?: never;
          organization_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "audit_log_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      v_component_availability: {
        Row: {
          active: boolean | null;
          archived_at: string | null;
          available_qty: number | null;
          barcode: string | null;
          created_at: string | null;
          id: string | null;
          is_low: boolean | null;
          low_stock_threshold: number | null;
          name: string | null;
          organization_id: string | null;
          physical_qty: number | null;
          reserved_qty: number | null;
          safety_stock: number | null;
          sku: string | null;
          unit_of_measure: string | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "components_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      v_listing_sync: {
        Row: {
          active: boolean | null;
          channel_code: string | null;
          channel_id: string | null;
          channel_name: string | null;
          computed_desired_qty: number | null;
          derived_available: number | null;
          desired_publish_qty: number | null;
          external_ean: string | null;
          external_offer_id: string | null;
          fulfillment_method: Database["public"]["Enums"]["fulfillment_method"] | null;
          id: string | null;
          inventory_owner: Database["public"]["Enums"]["inventory_owner"] | null;
          last_pushed_at: string | null;
          last_pushed_qty: number | null;
          last_synced_at: string | null;
          mapping_status: Database["public"]["Enums"]["mapping_status"] | null;
          note: string | null;
          organization_id: string | null;
          product_ean: string | null;
          product_id: string | null;
          product_sku: string | null;
          reconciliation_state: string | null;
          remote_reported_qty: number | null;
          stock_buffer: number | null;
          stock_cap: number | null;
          sync_status: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "channel_listings_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "channel_summary";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "channel_listings_channel_id_fkey";
            columns: ["channel_id"];
            isOneToOne: false;
            referencedRelation: "sales_channels";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "channel_listings_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "channel_listings_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "channel_listings_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "v_product_availability";
            referencedColumns: ["id"];
          },
        ];
      };
      v_product_availability: {
        Row: {
          active: boolean | null;
          archived_at: string | null;
          available_qty: number | null;
          bom_line_count: number | null;
          bottleneck_sku: string | null;
          created_at: string | null;
          ean: string | null;
          id: string | null;
          name: string | null;
          organization_id: string | null;
          product_type: Database["public"]["Enums"]["product_type"] | null;
          sku: string | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "products_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      v_reorder_suggestions: {
        Row: {
          available: number | null;
          component_id: string | null;
          low_stock_threshold: number | null;
          name: string | null;
          organization_id: string | null;
          safety_stock: number | null;
          sku: string | null;
          suggested_qty: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "components_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      v_stock_reconciliation: {
        Row: {
          component_id: string | null;
          in_sync: boolean | null;
          ledger_physical: number | null;
          ledger_reserved: number | null;
          physical_qty: number | null;
          reserved_qty: number | null;
          warehouse_id: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "component_stock_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "components";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "component_stock_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_component_availability";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "component_stock_component_id_fkey";
            columns: ["component_id"];
            isOneToOne: false;
            referencedRelation: "v_reorder_suggestions";
            referencedColumns: ["component_id"];
          },
          {
            foreignKeyName: "component_stock_warehouse_id_fkey";
            columns: ["warehouse_id"];
            isOneToOne: false;
            referencedRelation: "warehouses";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      _apply_stock: {
        Args: {
          _component: string;
          _order: string;
          _pdelta: number;
          _rdelta: number;
          _reason: string;
          _reference: string;
          _type: Database["public"]["Enums"]["movement_type"];
          _user: string;
          _warehouse: string;
        };
        Returns: undefined;
      };
      _chk: {
        Args: { _act: number; _exp: number; _name: string; _step: string };
        Returns: Json;
      };
      _ensure_primary: { Args: { _pid: string }; Returns: undefined };
      _err: { Args: { _msg: string; _row: number }; Returns: Json };
      _is_int: { Args: { _t: string }; Returns: boolean };
      _product_for_ean: {
        Args: { _ean: string; _org: string };
        Returns: string;
      };
      apply_bol_attributes: {
        Args: { _channel_id: string; _rows: Json };
        Returns: number;
      };
      apply_bol_enrichment: {
        Args: { _channel_id: string; _rows: Json };
        Returns: number;
      };
      apply_catalog_change: {
        Args: { _action: string; _data: Json; _org: string };
        Returns: string;
      };
      apply_location_delta: {
        Args: {
          _component: string;
          _delta: number;
          _location: string;
          _reason: string;
          _ref_id?: string;
          _ref_type?: string;
        };
        Returns: number;
      };
      apply_member_change: {
        Args: {
          _allow: boolean;
          _member: string;
          _org: string;
          _section: string;
        };
        Returns: undefined;
      };
      apply_member_role: {
        Args: {
          _email: string;
          _org: string;
          _role: Database["public"]["Enums"]["app_role"];
        };
        Returns: undefined;
      };
      apply_retail_observations: {
        Args: { _channel: string; _rows: Json; _run: string; _source: string };
        Returns: number;
      };
      apply_store_setup: {
        Args: { _channel: string; _event: string; _profile: Json };
        Returns: undefined;
      };
      apply_sync_settings: {
        Args: {
          _channel_id: string;
          _enabled: boolean;
          _interval_minutes: number;
        };
        Returns: undefined;
      };
      bootstrap_user: { Args: Record<PropertyKey, never>; Returns: string };
      can_operate: { Args: { _org: string }; Returns: boolean };
      can_purchase: { Args: { _org: string }; Returns: boolean };
      cancel_order: { Args: { _order_id: string }; Returns: undefined };
      capture_sale_line: {
        Args: {
          _amount: number;
          _child: string;
          _mother: string;
          _order: string;
          _pack: number;
          _qty: number;
          _ref: string;
        };
        Returns: string;
      };
      catalog_action: {
        Args: { _action: string; _data: Json; _org: string };
        Returns: string;
      };
      catalog_batch: {
        Args: { _ids: string[]; _org: string; _status: string };
        Returns: number;
      };
      catalog_refresh_batch: {
        Args: { _channel: string };
        Returns: {
          bol_product_id: string;
          external_ean: string;
          external_offer_id: string;
          needs_photo: boolean;
          product_id: string;
        }[];
      };
      change_member: {
        Args: {
          _allow: boolean;
          _member: string;
          _org: string;
          _section: string;
        };
        Returns: undefined;
      };
      channel_credential_status: {
        Args: Record<PropertyKey, never>;
        Returns: {
          channel_id: string;
          client_id_last4: string;
          last_error: string;
          status: string;
          updated_at: string;
        }[];
      };
      chat_action: {
        Args: { _data: Json; _event: string; _org: string };
        Returns: string;
      };
      check_delegation: {
        Args: { _member: string; _org: string };
        Returns: undefined;
      };
      choose_company: { Args: { _org: string }; Returns: undefined };
      claim_channel_sync: {
        Args: { _channel_id: string; _trigger: string };
        Returns: string;
      };
      commerce_receipt: {
        Args: {
          _action: string;
          _org: string;
          _request: string;
          _result?: string;
        };
        Returns: string;
      };
      confirm_listing: {
        Args: { _listing_id: string; _product_id: string };
        Returns: undefined;
      };
      create_manual_order: {
        Args: { _data: Json; _org: string };
        Returns: string;
      };
      current_org_id: { Args: Record<PropertyKey, never>; Returns: string };
      default_warehouse_id: { Args: { _org: string }; Returns: string };
      ensure_bol_mother_child: {
        Args: { _listing_id: string };
        Returns: string;
      };
      finish_channel_sync: {
        Args: { _channel_id: string; _result: Json; _run_id: string };
        Returns: undefined;
      };
      fulfill_order: { Args: { _order_id: string }; Returns: undefined };
      has_any_role: {
        Args: {
          _roles: Database["public"]["Enums"]["app_role"][];
          _user_id: string;
        };
        Returns: boolean;
      };
      has_org_role: {
        Args: {
          _org: string;
          _roles: Database["public"]["Enums"]["app_role"][];
        };
        Returns: boolean;
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      import_bom: { Args: { _apply?: boolean; _rows: Json }; Returns: Json };
      import_components: {
        Args: { _apply?: boolean; _rows: Json };
        Returns: Json;
      };
      import_listings: {
        Args: { _apply?: boolean; _rows: Json };
        Returns: Json;
      };
      import_products: {
        Args: { _apply?: boolean; _rows: Json };
        Returns: Json;
      };
      inspect_retail_return: {
        Args: { _item: string; _outcome: string; _record: string };
        Returns: string;
      };
      institution_action: {
        Args: {
          _approve?: boolean;
          _name?: string;
          _org: string;
          _request?: string;
        };
        Returns: undefined;
      };
      inventory_action: {
        Args: { _data: Json; _event: string; _org: string };
        Returns: string;
      };
      inventory_snapshot: { Args: { _org: string }; Returns: Json };
      is_org_member: { Args: { _org: string }; Returns: boolean };
      may_manage_store: { Args: { _channel: string }; Returns: boolean };
      may_read_thread: {
        Args: { _org: string; _thread: string };
        Returns: boolean;
      };
      merge_product_records: {
        Args: {
          _keep_target?: boolean;
          _master_reference?: string;
          _sources: string[];
          _stock_value?: number;
          _target: string;
        };
        Returns: undefined;
      };
      merge_products: {
        Args: {
          _keep_target?: boolean;
          _master_reference?: string;
          _sources: string[];
          _stock_value?: number;
          _target: string;
        };
        Returns: undefined;
      };
      mother_account_pool: {
        Args: { _account: string; _mother: string; _org: string };
        Returns: number;
      };
      mother_available: {
        Args: {
          _m: Omit<
            Database["public"]["Tables"]["mother_products"]["Row"],
            Database["public"]["Tables"]["mother_products"]["ComputedFields"]
          >;
        };
        Returns: number;
      };
      mother_plan_pushes: { Args: { _mother_id: string }; Returns: number };
      mother_reserve: {
        Args: {
          _ean: string;
          _order_ref: string;
          _org: string;
          _seller_account: string;
          _units: number;
        };
        Returns: string;
      };
      mother_transition: {
        Args: { _ean: string; _event: string; _order_ref: string; _org: string };
        Returns: undefined;
      };
      my_workspace: { Args: Record<PropertyKey, never>; Returns: Json };
      place_order: {
        Args: {
          _channel_id?: string;
          _external_ref?: string;
          _lines: Json;
          _note?: string;
          _warehouse_id?: string;
        };
        Returns: string;
      };
      plan_stock_sync: { Args: { _channel_id: string }; Returns: number };
      post_stock_movement: {
        Args: {
          _component_id: string;
          _movement_type: Database["public"]["Enums"]["movement_type"];
          _quantity: number;
          _reason: string;
          _reference?: string;
          _warehouse_id?: string;
        };
        Returns: undefined;
      };
      progress_orders: {
        Args: {
          _options?: Json;
          _orders: string[];
          _org: string;
          _stage: string;
        };
        Returns: number;
      };
      project_retail_order: {
        Args: {
          _r: Omit<
            Database["public"]["Tables"]["bol_readonly_records"]["Row"],
            Database["public"]["Tables"]["bol_readonly_records"]["ComputedFields"]
          >;
        };
        Returns: string;
      };
      receive_goods: {
        Args: { _lines: Json; _location: string; _po: string };
        Returns: string;
      };
      record_offer_values: {
        Args: { _channel_id: string; _rows: Json };
        Returns: number;
      };
      refresh_child_recipe: { Args: { _child: string }; Returns: undefined };
      remove_member: {
        Args: { _org: string; _user_id: string };
        Returns: undefined;
      };
      reset_product_attribute: {
        Args: { _key: string; _product_id: string };
        Returns: undefined;
      };
      retry_retail_reservation: {
        Args: { _org: string; _record: string };
        Returns: undefined;
      };
      run_acceptance_test: { Args: Record<PropertyKey, never>; Returns: Json };
      save_document: {
        Args: {
          _amount: number;
          _channel: string;
          _event: string;
          _items: Json;
          _org: string;
          _ref: string;
          _source: string;
        };
        Returns: string;
      };
      save_preferences: { Args: { _data: Json; _org: string }; Returns: string };
      save_store_setup: {
        Args: { _channel: string; _event: string; _profile: Json };
        Returns: undefined;
      };
      section_allowed: {
        Args: { _org: string; _section: string };
        Returns: boolean;
      };
      section_for_member: {
        Args: { _org: string; _section: string; _user: string };
        Returns: boolean;
      };
      set_bundle_contents: {
        Args: { _items: Json; _product_id: string };
        Returns: undefined;
      };
      set_channel_auto_sync: {
        Args: {
          _channel_id: string;
          _enabled: boolean;
          _interval_minutes: number;
        };
        Returns: undefined;
      };
      set_channel_company: {
        Args: { _channel_id: string; _company: Json };
        Returns: undefined;
      };
      set_channel_retailer: {
        Args: { _channel_id: string; _info: Json };
        Returns: undefined;
      };
      set_channel_status: {
        Args: { _channel_id: string; _message: string; _status: string };
        Returns: undefined;
      };
      set_listing_variant: {
        Args: {
          _color: string;
          _label: string;
          _listing_id: string;
          _pack: number;
        };
        Returns: undefined;
      };
      set_member_role: {
        Args: {
          _email: string;
          _org: string;
          _role: Database["public"]["Enums"]["app_role"];
        };
        Returns: undefined;
      };
      set_org_profile: {
        Args: { _org_id: string; _profile: Json };
        Returns: undefined;
      };
      set_personal_details: { Args: { _name: string }; Returns: undefined };
      set_primary_listing: { Args: { _listing_id: string }; Returns: undefined };
      set_product_as_stock_item: {
        Args: { _product_id: string };
        Returns: string;
      };
      set_product_attribute: {
        Args: {
          _key: string;
          _product_id: string;
          _source: string;
          _status: string;
          _value: string;
        };
        Returns: undefined;
      };
      set_product_bom: {
        Args: { _lines: Json; _product_id: string };
        Returns: undefined;
      };
      set_product_family: {
        Args: { _name: string; _product_id: string };
        Returns: undefined;
      };
      set_product_master: {
        Args: { _master_reference: string; _name: string; _product_id: string };
        Returns: undefined;
      };
      set_product_normal: { Args: { _product_id: string }; Returns: undefined };
      set_product_relationship: {
        Args: { _product_id: string; _status: string; _type: string };
        Returns: undefined;
      };
      set_sale_units: {
        Args: {
          _held: number;
          _line: string;
          _restocked: number;
          _shipped: number;
        };
        Returns: undefined;
      };
      set_store_profile: {
        Args: { _channel_id: string; _profile: Json };
        Returns: undefined;
      };
      shipping_details: {
        Args: { _options: Json; _order: string; _org: string };
        Returns: undefined;
      };
      supplier_action: {
        Args: { _data: Json; _event: string; _org: string };
        Returns: string;
      };
      unmerge_listing: { Args: { _listing_id: string }; Returns: string };
      upsert_bol_offers: {
        Args: { _channel_id: string; _full?: boolean; _offers: Json };
        Returns: Json;
      };
    };
    Enums: {
      app_role:
        | "admin"
        | "warehouse"
        | "viewer"
        | "owner"
        | "ops"
        | "purchasing"
        | "accounting"
        | "readonly";
      carrier_code: "postnl" | "dhl" | "dpd" | "bpost" | "other";
      fulfillment_method: "FBR" | "FBB";
      inventory_owner: "INTERNAL" | "BOL";
      location_kind:
        "zone" | "aisle" | "rack" | "shelf" | "bin" | "quarantine" | "receiving" | "packing";
      mapping_status: "UNMAPPED" | "SUGGESTED" | "CONFIRMED" | "EXCEPTION";
      movement_type:
        "receipt" | "adjustment" | "reservation" | "release" | "sale" | "return" | "damaged";
      order_status: "placed" | "fulfilled" | "cancelled";
      outbox_status: "queued" | "sending" | "succeeded" | "failed" | "superseded";
      pick_status: "open" | "picking" | "picked" | "packing" | "packed" | "cancelled";
      po_status: "draft" | "sent" | "partially_received" | "received" | "cancelled";
      product_type: "SIMPLE" | "BUNDLE";
      return_disposition: "restock" | "repair" | "dispose" | "return_to_supplier";
      return_status:
        "announced" | "received" | "inspecting" | "dispositioned" | "refunded" | "closed";
      shipment_status:
        | "draft"
        | "label_created"
        | "handed_over"
        | "in_transit"
        | "delivered"
        | "exception"
        | "cancelled";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "admin",
        "warehouse",
        "viewer",
        "owner",
        "ops",
        "purchasing",
        "accounting",
        "readonly",
      ],
      carrier_code: ["postnl", "dhl", "dpd", "bpost", "other"],
      fulfillment_method: ["FBR", "FBB"],
      inventory_owner: ["INTERNAL", "BOL"],
      location_kind: [
        "zone",
        "aisle",
        "rack",
        "shelf",
        "bin",
        "quarantine",
        "receiving",
        "packing",
      ],
      mapping_status: ["UNMAPPED", "SUGGESTED", "CONFIRMED", "EXCEPTION"],
      movement_type: [
        "receipt",
        "adjustment",
        "reservation",
        "release",
        "sale",
        "return",
        "damaged",
      ],
      order_status: ["placed", "fulfilled", "cancelled"],
      outbox_status: ["queued", "sending", "succeeded", "failed", "superseded"],
      pick_status: ["open", "picking", "picked", "packing", "packed", "cancelled"],
      po_status: ["draft", "sent", "partially_received", "received", "cancelled"],
      product_type: ["SIMPLE", "BUNDLE"],
      return_disposition: ["restock", "repair", "dispose", "return_to_supplier"],
      return_status: ["announced", "received", "inspecting", "dispositioned", "refunded", "closed"],
      shipment_status: [
        "draft",
        "label_created",
        "handed_over",
        "in_transit",
        "delivered",
        "exception",
        "cancelled",
      ],
    },
  },
} as const;
