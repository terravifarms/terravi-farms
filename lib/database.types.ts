export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: { Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json }; Returns: Json };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      alert_acks: {
        Row: {
          acked_at: string;
          acked_by: string | null;
          alert_key: string;
        };
        ComputedFields: never;
        Insert: {
          acked_at?: string;
          acked_by?: string | null;
          alert_key: string;
        };
        Update: {
          acked_at?: string;
          acked_by?: string | null;
          alert_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'alert_acks_acked_by_fkey';
            columns: ['acked_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      audit_log: {
        Row: {
          action: string;
          changed_at: string;
          changed_by: string | null;
          id: number;
          new_values: Json | null;
          old_values: Json | null;
          record_id: string | null;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          changed_at?: string;
          changed_by?: string | null;
          id?: never;
          new_values?: Json | null;
          old_values?: Json | null;
          record_id?: string | null;
          table_name: string;
        };
        Update: {
          action?: string;
          changed_at?: string;
          changed_by?: string | null;
          id?: never;
          new_values?: Json | null;
          old_values?: Json | null;
          record_id?: string | null;
          table_name?: string;
        };
        Relationships: [];
      };
      backup_codes: {
        Row: {
          code_hash: string;
          created_at: string;
          id: number;
          used_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          code_hash: string;
          created_at?: string;
          id?: never;
          used_at?: string | null;
          user_id: string;
        };
        Update: {
          code_hash?: string;
          created_at?: string;
          id?: never;
          used_at?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      bird_changes: {
        Row: {
          amount: number | null;
          birds: number;
          buyer: string | null;
          change_date: string;
          change_reason: string | null;
          created_at: string;
          difference: number;
          flock_id: number;
          id: number;
          kind: Database['public']['Enums']['bird_change_kind'];
          note: string | null;
          recorded_by: string | null;
          to_flock_id: number | null;
        };
        ComputedFields: never;
        Insert: {
          amount?: number | null;
          birds: number;
          buyer?: string | null;
          change_date: string;
          change_reason?: string | null;
          created_at?: string;
          difference?: number;
          flock_id: number;
          id?: never;
          kind: Database['public']['Enums']['bird_change_kind'];
          note?: string | null;
          recorded_by?: string | null;
          to_flock_id?: number | null;
        };
        Update: {
          amount?: number | null;
          birds?: number;
          buyer?: string | null;
          change_date?: string;
          change_reason?: string | null;
          created_at?: string;
          difference?: number;
          flock_id?: number;
          id?: never;
          kind?: Database['public']['Enums']['bird_change_kind'];
          note?: string | null;
          recorded_by?: string | null;
          to_flock_id?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'bird_changes_flock_id_fkey';
            columns: ['flock_id'];
            isOneToOne: false;
            referencedRelation: 'flocks';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bird_changes_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bird_changes_to_flock_id_fkey';
            columns: ['to_flock_id'];
            isOneToOne: false;
            referencedRelation: 'flocks';
            referencedColumns: ['id'];
          },
        ];
      };
      blocks: {
        Row: {
          code: string;
          id: number;
          name: string | null;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          id?: never;
          name?: string | null;
        };
        Update: {
          code?: string;
          id?: never;
          name?: string | null;
        };
        Relationships: [];
      };
      cancelled_records: {
        Row: {
          cancelled_at: string;
          cancelled_by: string | null;
          id: number;
          reason: string;
          record: NonNullable<Json>;
          record_date: string | null;
          record_id: number;
          recorded_by: string | null;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          cancelled_at?: string;
          cancelled_by?: string | null;
          id?: never;
          reason: string;
          record: NonNullable<Json>;
          record_date?: string | null;
          record_id: number;
          recorded_by?: string | null;
          table_name: string;
        };
        Update: {
          cancelled_at?: string;
          cancelled_by?: string | null;
          id?: never;
          reason?: string;
          record?: NonNullable<Json>;
          record_date?: string | null;
          record_id?: number;
          recorded_by?: string | null;
          table_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cancelled_records_cancelled_by_fkey';
            columns: ['cancelled_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cancelled_records_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      collection_slots: {
        Row: {
          active: boolean;
          id: number;
          label: string;
          slot_time: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          id?: never;
          label: string;
          slot_time: string;
        };
        Update: {
          active?: boolean;
          id?: never;
          label?: string;
          slot_time?: string;
        };
        Relationships: [];
      };
      customers: {
        Row: {
          active: boolean;
          created_by: string | null;
          credit_allowed: boolean;
          credit_limit: number | null;
          id: number;
          name: string;
          note: string | null;
          opening_balance: number;
          phone: string | null;
          type: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_by?: string | null;
          credit_allowed?: boolean;
          credit_limit?: number | null;
          id?: never;
          name: string;
          note?: string | null;
          opening_balance?: number;
          phone?: string | null;
          type?: string;
          updated_by?: string | null;
        };
        Update: {
          active?: boolean;
          created_by?: string | null;
          credit_allowed?: boolean;
          credit_limit?: number | null;
          id?: never;
          name?: string;
          note?: string | null;
          opening_balance?: number;
          phone?: string | null;
          type?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'customers_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'customers_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      daily_bird_records: {
        Row: {
          birds_in: number;
          birds_out: number;
          birds_sold: number;
          change_reason: string | null;
          count_correction: number;
          created_at: string;
          culls: number;
          feed_kg: number | null;
          flock_id: number;
          id: number;
          mortality: number;
          mortality_cause: string | null;
          note: string | null;
          record_date: string;
          recorded_by: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          birds_in?: number;
          birds_out?: number;
          birds_sold?: number;
          change_reason?: string | null;
          count_correction?: number;
          created_at?: string;
          culls?: number;
          feed_kg?: number | null;
          flock_id: number;
          id?: never;
          mortality?: number;
          mortality_cause?: string | null;
          note?: string | null;
          record_date: string;
          recorded_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          birds_in?: number;
          birds_out?: number;
          birds_sold?: number;
          change_reason?: string | null;
          count_correction?: number;
          created_at?: string;
          culls?: number;
          feed_kg?: number | null;
          flock_id?: number;
          id?: never;
          mortality?: number;
          mortality_cause?: string | null;
          note?: string | null;
          record_date?: string;
          recorded_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'daily_bird_records_flock_id_fkey';
            columns: ['flock_id'];
            isOneToOne: false;
            referencedRelation: 'flocks';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'daily_bird_records_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'daily_bird_records_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      day_closings: {
        Row: {
          close_date: string;
          closed_at: string;
          closed_by: string | null;
          counted_eggs: number;
          difference: number | null;
          note: string | null;
          system_eggs: number;
        };
        ComputedFields: never;
        Insert: {
          close_date: string;
          closed_at?: string;
          closed_by?: string | null;
          counted_eggs: number;
          difference?: never;
          note?: string | null;
          system_eggs: number;
        };
        Update: {
          close_date?: string;
          closed_at?: string;
          closed_by?: string | null;
          counted_eggs?: number;
          difference?: never;
          note?: string | null;
          system_eggs?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'day_closings_closed_by_fkey';
            columns: ['closed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      egg_adjustments: {
        Row: {
          adjust_date: string;
          created_at: string;
          eggs: number;
          id: number;
          note: string;
          reason: Database['public']['Enums']['adjust_reason'];
          recorded_by: string | null;
          size_id: number | null;
        };
        ComputedFields: never;
        Insert: {
          adjust_date: string;
          created_at?: string;
          eggs: number;
          id?: never;
          note: string;
          reason: Database['public']['Enums']['adjust_reason'];
          recorded_by?: string | null;
          size_id?: number | null;
        };
        Update: {
          adjust_date?: string;
          created_at?: string;
          eggs?: number;
          id?: never;
          note?: string;
          reason?: Database['public']['Enums']['adjust_reason'];
          recorded_by?: string | null;
          size_id?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'egg_adjustments_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'egg_adjustments_size_id_fkey';
            columns: ['size_id'];
            isOneToOne: false;
            referencedRelation: 'egg_sizes';
            referencedColumns: ['id'];
          },
        ];
      };
      egg_collections: {
        Row: {
          broken: number;
          change_reason: string | null;
          collect_date: string;
          created_at: string;
          eggs: number;
          flock_id: number | null;
          id: number;
          note: string | null;
          recorded_by: string | null;
          room_id: number;
          slot_id: number;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          broken?: number;
          change_reason?: string | null;
          collect_date: string;
          created_at?: string;
          eggs: number;
          flock_id?: number | null;
          id?: never;
          note?: string | null;
          recorded_by?: string | null;
          room_id: number;
          slot_id: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          broken?: number;
          change_reason?: string | null;
          collect_date?: string;
          created_at?: string;
          eggs?: number;
          flock_id?: number | null;
          id?: never;
          note?: string | null;
          recorded_by?: string | null;
          room_id?: number;
          slot_id?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'egg_collections_flock_id_fkey';
            columns: ['flock_id'];
            isOneToOne: false;
            referencedRelation: 'flocks';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'egg_collections_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'egg_collections_room_id_fkey';
            columns: ['room_id'];
            isOneToOne: false;
            referencedRelation: 'rooms';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'egg_collections_slot_id_fkey';
            columns: ['slot_id'];
            isOneToOne: false;
            referencedRelation: 'collection_slots';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'egg_collections_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      egg_gradings: {
        Row: {
          created_at: string;
          eggs: number;
          graded_on: string;
          id: number;
          note: string | null;
          recorded_by: string | null;
          size_id: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          eggs: number;
          graded_on: string;
          id?: never;
          note?: string | null;
          recorded_by?: string | null;
          size_id: number;
        };
        Update: {
          created_at?: string;
          eggs?: number;
          graded_on?: string;
          id?: never;
          note?: string | null;
          recorded_by?: string | null;
          size_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'egg_gradings_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'egg_gradings_size_id_fkey';
            columns: ['size_id'];
            isOneToOne: false;
            referencedRelation: 'egg_sizes';
            referencedColumns: ['id'];
          },
        ];
      };
      egg_prices: {
        Row: {
          effective_from: string;
          high_price: number;
          id: number;
          low_price: number;
          size_id: number;
        };
        ComputedFields: never;
        Insert: {
          effective_from: string;
          high_price: number;
          id?: never;
          low_price: number;
          size_id: number;
        };
        Update: {
          effective_from?: string;
          high_price?: number;
          id?: never;
          low_price?: number;
          size_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'egg_prices_size_id_fkey';
            columns: ['size_id'];
            isOneToOne: false;
            referencedRelation: 'egg_sizes';
            referencedColumns: ['id'];
          },
        ];
      };
      egg_sizes: {
        Row: {
          active: boolean;
          id: number;
          name: string;
          sort: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          id?: never;
          name: string;
          sort?: number;
        };
        Update: {
          active?: boolean;
          id?: never;
          name?: string;
          sort?: number;
        };
        Relationships: [];
      };
      flocks: {
        Row: {
          age_days_at_placement: number;
          batch_code: string;
          breed: string | null;
          closed_on: string | null;
          count_date: string;
          date_placed: string;
          id: number;
          note: string | null;
          room_id: number;
          source: string | null;
          stage: Database['public']['Enums']['flock_stage'];
          starting_birds: number;
        };
        ComputedFields: never;
        Insert: {
          age_days_at_placement?: number;
          batch_code: string;
          breed?: string | null;
          closed_on?: string | null;
          count_date: string;
          date_placed: string;
          id?: never;
          note?: string | null;
          room_id: number;
          source?: string | null;
          stage?: Database['public']['Enums']['flock_stage'];
          starting_birds: number;
        };
        Update: {
          age_days_at_placement?: number;
          batch_code?: string;
          breed?: string | null;
          closed_on?: string | null;
          count_date?: string;
          date_placed?: string;
          id?: never;
          note?: string | null;
          room_id?: number;
          source?: string | null;
          stage?: Database['public']['Enums']['flock_stage'];
          starting_birds?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'flocks_room_id_fkey';
            columns: ['room_id'];
            isOneToOne: false;
            referencedRelation: 'rooms';
            referencedColumns: ['id'];
          },
        ];
      };
      item_movements: {
        Row: {
          batch_no: string | null;
          created_at: string;
          direction: Database['public']['Enums']['move_direction'];
          expiry_date: string | null;
          id: number;
          item_id: number;
          move_date: string;
          particulars: string | null;
          quantity: number;
          recorded_by: string | null;
          remarks: string | null;
          room_id: number | null;
          supplier: string | null;
          unit_cost: number | null;
        };
        ComputedFields: never;
        Insert: {
          batch_no?: string | null;
          created_at?: string;
          direction: Database['public']['Enums']['move_direction'];
          expiry_date?: string | null;
          id?: never;
          item_id: number;
          move_date: string;
          particulars?: string | null;
          quantity: number;
          recorded_by?: string | null;
          remarks?: string | null;
          room_id?: number | null;
          supplier?: string | null;
          unit_cost?: number | null;
        };
        Update: {
          batch_no?: string | null;
          created_at?: string;
          direction?: Database['public']['Enums']['move_direction'];
          expiry_date?: string | null;
          id?: never;
          item_id?: number;
          move_date?: string;
          particulars?: string | null;
          quantity?: number;
          recorded_by?: string | null;
          remarks?: string | null;
          room_id?: number | null;
          supplier?: string | null;
          unit_cost?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'item_movements_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'item_movements_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'v_item_stock';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'item_movements_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'item_movements_room_id_fkey';
            columns: ['room_id'];
            isOneToOne: false;
            referencedRelation: 'rooms';
            referencedColumns: ['id'];
          },
        ];
      };
      items: {
        Row: {
          active: boolean;
          category: Database['public']['Enums']['item_category'];
          cost_price: number | null;
          egg_withdrawal_days: number;
          id: number;
          min_level: number;
          name: string;
          selling_price: number | null;
          unit: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          category: Database['public']['Enums']['item_category'];
          cost_price?: number | null;
          egg_withdrawal_days?: number;
          id?: never;
          min_level?: number;
          name: string;
          selling_price?: number | null;
          unit?: string;
        };
        Update: {
          active?: boolean;
          category?: Database['public']['Enums']['item_category'];
          cost_price?: number | null;
          egg_withdrawal_days?: number;
          id?: never;
          min_level?: number;
          name?: string;
          selling_price?: number | null;
          unit?: string;
        };
        Relationships: [];
      };
      login_locks: {
        Row: {
          failures: number;
          last_failed_at: string | null;
          locked_until: string | null;
          username: string;
        };
        ComputedFields: never;
        Insert: {
          failures?: number;
          last_failed_at?: string | null;
          locked_until?: string | null;
          username: string;
        };
        Update: {
          failures?: number;
          last_failed_at?: string | null;
          locked_until?: string | null;
          username?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          amount: number;
          confirmed_at: string | null;
          confirmed_by: string | null;
          created_at: string;
          customer_id: number | null;
          id: number;
          method: Database['public']['Enums']['pay_method'];
          paid_on: string;
          reference: string | null;
          reject_reason: string | null;
          reported_by: string | null;
          sale_id: number | null;
          status: Database['public']['Enums']['pay_status'];
          counts_as_paid: boolean | null;
        };
        ComputedFields: 'counts_as_paid';
        Insert: {
          amount: number;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          created_at?: string;
          customer_id?: number | null;
          id?: never;
          method: Database['public']['Enums']['pay_method'];
          paid_on: string;
          reference?: string | null;
          reject_reason?: string | null;
          reported_by?: string | null;
          sale_id?: number | null;
          status?: Database['public']['Enums']['pay_status'];
        };
        Update: {
          amount?: number;
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          created_at?: string;
          customer_id?: number | null;
          id?: never;
          method?: Database['public']['Enums']['pay_method'];
          paid_on?: string;
          reference?: string | null;
          reject_reason?: string | null;
          reported_by?: string | null;
          sale_id?: number | null;
          status?: Database['public']['Enums']['pay_status'];
        };
        Relationships: [
          {
            foreignKeyName: 'payments_confirmed_by_fkey';
            columns: ['confirmed_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'v_customer_balances';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_reported_by_fkey';
            columns: ['reported_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_sale_id_fkey';
            columns: ['sale_id'];
            isOneToOne: false;
            referencedRelation: 'sales';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_sale_id_fkey';
            columns: ['sale_id'];
            isOneToOne: false;
            referencedRelation: 'v_sales';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          active: boolean;
          can_confirm_payments: boolean;
          created_at: string;
          full_name: string;
          id: string;
          must_change_password: boolean;
          phone: string | null;
          role: Database['public']['Enums']['user_role'];
          username: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          can_confirm_payments?: boolean;
          created_at?: string;
          full_name: string;
          id: string;
          must_change_password?: boolean;
          phone?: string | null;
          role?: Database['public']['Enums']['user_role'];
          username?: string | null;
        };
        Update: {
          active?: boolean;
          can_confirm_payments?: boolean;
          created_at?: string;
          full_name?: string;
          id?: string;
          must_change_password?: boolean;
          phone?: string | null;
          role?: Database['public']['Enums']['user_role'];
          username?: string | null;
        };
        Relationships: [];
      };
      rooms: {
        Row: {
          block_id: number;
          capacity: number | null;
          code: string;
          id: number;
          sort: number;
          status: Database['public']['Enums']['room_status'];
        };
        ComputedFields: never;
        Insert: {
          block_id: number;
          capacity?: number | null;
          code: string;
          id?: never;
          sort?: number;
          status?: Database['public']['Enums']['room_status'];
        };
        Update: {
          block_id?: number;
          capacity?: number | null;
          code?: string;
          id?: never;
          sort?: number;
          status?: Database['public']['Enums']['room_status'];
        };
        Relationships: [
          {
            foreignKeyName: 'rooms_block_id_fkey';
            columns: ['block_id'];
            isOneToOne: false;
            referencedRelation: 'blocks';
            referencedColumns: ['id'];
          },
        ];
      };
      sale_items: {
        Row: {
          bonus_crates: number;
          crates: number;
          eggs_out: number;
          id: number;
          line_total: number | null;
          loose_eggs: number;
          price_per_crate: number | null;
          sale_id: number;
          size_id: number | null;
        };
        ComputedFields: never;
        Insert: {
          bonus_crates?: number;
          crates?: number;
          eggs_out?: number;
          id?: never;
          line_total?: number | null;
          loose_eggs?: number;
          price_per_crate?: number | null;
          sale_id: number;
          size_id?: number | null;
        };
        Update: {
          bonus_crates?: number;
          crates?: number;
          eggs_out?: number;
          id?: never;
          line_total?: number | null;
          loose_eggs?: number;
          price_per_crate?: number | null;
          sale_id?: number;
          size_id?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'sale_items_sale_id_fkey';
            columns: ['sale_id'];
            isOneToOne: false;
            referencedRelation: 'sales';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sale_items_sale_id_fkey';
            columns: ['sale_id'];
            isOneToOne: false;
            referencedRelation: 'v_sales';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sale_items_size_id_fkey';
            columns: ['size_id'];
            isOneToOne: false;
            referencedRelation: 'egg_sizes';
            referencedColumns: ['id'];
          },
        ];
      };
      sales: {
        Row: {
          buyer_name: string | null;
          client_ref: string | null;
          collected_by: string | null;
          created_at: string;
          customer_id: number | null;
          id: number;
          note: string | null;
          override_reason: string | null;
          purpose: Database['public']['Enums']['sale_purpose'];
          purpose_note: string | null;
          recorded_by: string | null;
          released_by: string | null;
          released_on: string | null;
          sale_date: string;
          status: Database['public']['Enums']['sale_status'];
          total_amount: number | null;
          updated_at: string;
          updated_by: string | null;
          void_reason: string | null;
        };
        ComputedFields: never;
        Insert: {
          buyer_name?: string | null;
          client_ref?: string | null;
          collected_by?: string | null;
          created_at?: string;
          customer_id?: number | null;
          id?: never;
          note?: string | null;
          override_reason?: string | null;
          purpose?: Database['public']['Enums']['sale_purpose'];
          purpose_note?: string | null;
          recorded_by?: string | null;
          released_by?: string | null;
          released_on?: string | null;
          sale_date: string;
          status?: Database['public']['Enums']['sale_status'];
          total_amount?: number | null;
          updated_at?: string;
          updated_by?: string | null;
          void_reason?: string | null;
        };
        Update: {
          buyer_name?: string | null;
          client_ref?: string | null;
          collected_by?: string | null;
          created_at?: string;
          customer_id?: number | null;
          id?: never;
          note?: string | null;
          override_reason?: string | null;
          purpose?: Database['public']['Enums']['sale_purpose'];
          purpose_note?: string | null;
          recorded_by?: string | null;
          released_by?: string | null;
          released_on?: string | null;
          sale_date?: string;
          status?: Database['public']['Enums']['sale_status'];
          total_amount?: number | null;
          updated_at?: string;
          updated_by?: string | null;
          void_reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'sales_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'v_customer_balances';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_released_by_fkey';
            columns: ['released_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      session_use: {
        Row: {
          last_used_at: string;
          session_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          last_used_at?: string;
          session_id: string;
          user_id: string;
        };
        Update: {
          last_used_at?: string;
          session_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      settings: {
        Row: {
          bird_capacity: number;
          bonus_min_crates: number;
          bonus_pct: number;
          broken_in_total: boolean;
          crate_size: number;
          farm_name: string;
          farm_phone: string | null;
          id: boolean;
          late_entry_days: number;
          mortality_alert_pct: number;
          production_drop_points: number;
          summary_email: string | null;
          summary_whatsapp: string | null;
          unpaid_alert_days: number;
          updated_at: string;
          water_drop_pct: number;
          water_litres_per_1000: number;
        };
        ComputedFields: never;
        Insert: {
          bird_capacity?: number;
          bonus_min_crates?: number;
          bonus_pct?: number;
          broken_in_total?: boolean;
          crate_size?: number;
          farm_name?: string;
          farm_phone?: string | null;
          id?: boolean;
          late_entry_days?: number;
          mortality_alert_pct?: number;
          production_drop_points?: number;
          summary_email?: string | null;
          summary_whatsapp?: string | null;
          unpaid_alert_days?: number;
          updated_at?: string;
          water_drop_pct?: number;
          water_litres_per_1000?: number;
        };
        Update: {
          bird_capacity?: number;
          bonus_min_crates?: number;
          bonus_pct?: number;
          broken_in_total?: boolean;
          crate_size?: number;
          farm_name?: string;
          farm_phone?: string | null;
          id?: boolean;
          late_entry_days?: number;
          mortality_alert_pct?: number;
          production_drop_points?: number;
          summary_email?: string | null;
          summary_whatsapp?: string | null;
          unpaid_alert_days?: number;
          updated_at?: string;
          water_drop_pct?: number;
          water_litres_per_1000?: number;
        };
        Relationships: [];
      };
      tank_readings: {
        Row: {
          created_at: string;
          id: number;
          level_litres: number;
          note: string | null;
          read_at: string;
          recorded_by: string | null;
          refill_litres: number;
          tank_id: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: never;
          level_litres: number;
          note?: string | null;
          read_at?: string;
          recorded_by?: string | null;
          refill_litres?: number;
          tank_id: number;
        };
        Update: {
          created_at?: string;
          id?: never;
          level_litres?: number;
          note?: string | null;
          read_at?: string;
          recorded_by?: string | null;
          refill_litres?: number;
          tank_id?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'tank_readings_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'tank_readings_tank_id_fkey';
            columns: ['tank_id'];
            isOneToOne: false;
            referencedRelation: 'water_tanks';
            referencedColumns: ['id'];
          },
        ];
      };
      treatments: {
        Row: {
          created_at: string;
          dose: string | null;
          eggs_safe_from: string | null;
          flock_id: number;
          id: number;
          item_id: number | null;
          kind: Database['public']['Enums']['treatment_kind'];
          note: string | null;
          plan_id: number | null;
          product_name: string;
          recorded_by: string | null;
          route: string | null;
          treatment_date: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          dose?: string | null;
          eggs_safe_from?: string | null;
          flock_id: number;
          id?: never;
          item_id?: number | null;
          kind: Database['public']['Enums']['treatment_kind'];
          note?: string | null;
          plan_id?: number | null;
          product_name: string;
          recorded_by?: string | null;
          route?: string | null;
          treatment_date: string;
        };
        Update: {
          created_at?: string;
          dose?: string | null;
          eggs_safe_from?: string | null;
          flock_id?: number;
          id?: never;
          item_id?: number | null;
          kind?: Database['public']['Enums']['treatment_kind'];
          note?: string | null;
          plan_id?: number | null;
          product_name?: string;
          recorded_by?: string | null;
          route?: string | null;
          treatment_date?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'treatments_flock_id_fkey';
            columns: ['flock_id'];
            isOneToOne: false;
            referencedRelation: 'flocks';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'treatments_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'treatments_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'v_item_stock';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'treatments_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'vaccine_plan';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'treatments_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      user_blocks: {
        Row: {
          block_id: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          block_id: number;
          user_id: string;
        };
        Update: {
          block_id?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'user_blocks_block_id_fkey';
            columns: ['block_id'];
            isOneToOne: false;
            referencedRelation: 'blocks';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'user_blocks_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      vaccine_plan: {
        Row: {
          active: boolean;
          age_days: number;
          created_on: string;
          id: number;
          item_id: number | null;
          kind: Database['public']['Enums']['treatment_kind'];
          name: string;
          note: string | null;
          route: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          age_days: number;
          created_on?: string;
          id?: never;
          item_id?: number | null;
          kind?: Database['public']['Enums']['treatment_kind'];
          name: string;
          note?: string | null;
          route?: string | null;
        };
        Update: {
          active?: boolean;
          age_days?: number;
          created_on?: string;
          id?: never;
          item_id?: number | null;
          kind?: Database['public']['Enums']['treatment_kind'];
          name?: string;
          note?: string | null;
          route?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'vaccine_plan_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'vaccine_plan_item_id_fkey';
            columns: ['item_id'];
            isOneToOne: false;
            referencedRelation: 'v_item_stock';
            referencedColumns: ['id'];
          },
        ];
      };
      water_tanks: {
        Row: {
          active: boolean;
          capacity_litres: number;
          id: number;
          low_pct: number;
          name: string;
          serves: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          capacity_litres: number;
          id?: never;
          low_pct?: number;
          name: string;
          serves?: string | null;
        };
        Update: {
          active?: boolean;
          capacity_litres?: number;
          id?: never;
          low_pct?: number;
          name?: string;
          serves?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      v_activity: {
        Row: {
          at: string | null;
          kind: string | null;
          what: string | null;
          who: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      v_audit: {
        Row: {
          action: string;
          area: string | null;
          changed: string[] | null;
          changed_at: string;
          changed_by: string | null;
          did: string | null;
          id: number;
          new_values: Json | null;
          old_values: Json | null;
          reason: string | null;
          record: string | null;
          table_name: string;
          who: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      v_collections: {
        Row: {
          broken: number;
          change_reason: string | null;
          collect_date: string;
          created_at: string;
          eggs: number;
          flock_id: number | null;
          good_eggs: number | null;
          id: number;
          laid_eggs: number | null;
          note: string | null;
          recorded_by: string | null;
          room_id: number;
          slot_id: number;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'egg_collections_flock_id_fkey';
            columns: ['flock_id'];
            isOneToOne: false;
            referencedRelation: 'flocks';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'egg_collections_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'egg_collections_room_id_fkey';
            columns: ['room_id'];
            isOneToOne: false;
            referencedRelation: 'rooms';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'egg_collections_slot_id_fkey';
            columns: ['slot_id'];
            isOneToOne: false;
            referencedRelation: 'collection_slots';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'egg_collections_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      v_customer_balances: {
        Row: {
          active: boolean;
          balance: number | null;
          crates_taken: number;
          created_by: string | null;
          credit_allowed: boolean;
          credit_limit: number | null;
          id: number;
          last_sale: string | null;
          name: string;
          note: string | null;
          opening_balance: number;
          phone: string | null;
          type: string;
          unpriced_sales: number;
          updated_by: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'customers_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'customers_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      v_item_stock: {
        Row: {
          active: boolean;
          balance: number | null;
          category: Database['public']['Enums']['item_category'];
          cost_price: number | null;
          egg_withdrawal_days: number;
          id: number;
          min_level: number;
          name: string;
          next_expiry: string | null;
          selling_price: number | null;
          unit: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean | null;
          balance?: never;
          category?: Database['public']['Enums']['item_category'] | null;
          cost_price?: number | null;
          egg_withdrawal_days?: number | null;
          id?: number | null;
          min_level?: number | null;
          name?: string | null;
          next_expiry?: never;
          selling_price?: number | null;
          unit?: string | null;
        };
        Update: {
          active?: boolean | null;
          balance?: never;
          category?: Database['public']['Enums']['item_category'] | null;
          cost_price?: number | null;
          egg_withdrawal_days?: number | null;
          id?: number | null;
          min_level?: number | null;
          name?: string | null;
          next_expiry?: never;
          selling_price?: number | null;
          unit?: string | null;
        };
        Relationships: [];
      };
      v_sales: {
        Row: {
          bonus_crates: number;
          buyer: string | null;
          buyer_name: string | null;
          collected_by: string | null;
          crates: number;
          created_at: string;
          customer_id: number | null;
          eggs_out: number;
          id: number;
          loose_eggs: number;
          note: string | null;
          override_reason: string | null;
          owing: number | null;
          paid: number;
          purpose: Database['public']['Enums']['sale_purpose'];
          purpose_note: string | null;
          recorded_by: string | null;
          released_by: string | null;
          released_on: string | null;
          sale_date: string;
          status: Database['public']['Enums']['sale_status'];
          total_amount: number | null;
          unpriced: boolean | null;
          updated_at: string;
          updated_by: string | null;
          void_reason: string | null;
          waiting_confirmation: number;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'sales_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'customers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_customer_id_fkey';
            columns: ['customer_id'];
            isOneToOne: false;
            referencedRelation: 'v_customer_balances';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_released_by_fkey';
            columns: ['released_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'sales_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      v_stock_by_size: {
        Row: {
          eggs: number | null;
          id: number | null;
          name: string | null;
          sort: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      v_tank_use: {
        Row: {
          capacity_litres: number;
          created_at: string;
          id: number;
          level_litres: number;
          level_pct: number | null;
          low_pct: number;
          note: string | null;
          read_at: string;
          read_on: string | null;
          recorded_by: string | null;
          refill_litres: number;
          tank: string;
          tank_id: number;
          used_litres: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'tank_readings_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'tank_readings_tank_id_fkey';
            columns: ['tank_id'];
            isOneToOne: false;
            referencedRelation: 'water_tanks';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Functions: {
      add_room: {
        Args: {
          p_age_days?: number;
          p_batch?: string;
          p_birds: number;
          p_block: number;
          p_breed?: string;
          p_capacity: number;
          p_code: string;
          p_date: string;
          p_source?: string;
          p_stage: Database['public']['Enums']['flock_stage'];
        };
        Returns: number;
      };
      app_role: { Args: Record<PropertyKey, never>; Returns: Database['public']['Enums']['user_role'] };
      birds_at: { Args: { p_date: string; p_flock: number }; Returns: number };
      can_use_room: { Args: { p_room: number }; Returns: boolean };
      cancel_record: { Args: { p_id: number; p_reason: string; p_table: string }; Returns: undefined };
      check_entry_date: {
        Args: { p_date: string; p_is_update: boolean; p_owner: string; p_reason: string };
        Returns: undefined;
      };
      close_day: { Args: { p_counted: number; p_date: string; p_note: string }; Returns: undefined };
      confirm_payment: { Args: { p_ok: boolean; p_payment: number; p_reason?: string }; Returns: undefined };
      counts_as_paid: {
        Args: {
          p: Omit<
            Database['public']['Tables']['payments']['Row'],
            Database['public']['Tables']['payments']['ComputedFields']
          >;
        };
        Returns: boolean;
      };
      create_sale: {
        Args: {
          p_buyer: string;
          p_client_ref?: string;
          p_collected_by: string;
          p_customer: number;
          p_items: Json;
          p_method?: Database['public']['Enums']['pay_method'];
          p_note: string;
          p_paid?: number;
          p_purpose: Database['public']['Enums']['sale_purpose'];
          p_purpose_note: string;
          p_reference?: string;
          p_sale_date?: string;
        };
        Returns: number;
      };
      current_alerts: {
        Args: { p_date: string };
        Returns: {
          alert_key: string;
          link: string;
          message: string;
          severity: string;
        }[];
      };
      daily_trend: {
        Args: { p_days?: number; p_to: string };
        Returns: {
          broken: number;
          day: string;
          eggs: number;
          mortality: number;
          sold_eggs: number;
        }[];
      };
      dashboard: { Args: { p_date: string }; Returns: Json };
      day_totals: {
        Args: { p_from: string; p_to: string };
        Returns: {
          birds_end: number;
          broken: number;
          crates_sold: number;
          culled: number;
          day: string;
          deaths: number;
          eggs: number;
          feed_kg: number;
          production: number;
          sales: number;
          sales_value: number;
          water_used: number;
        }[];
      };
      egg_day: {
        Args: { p_date: string };
        Returns: {
          adjusted: number;
          broken: number;
          closing: number;
          collected: number;
          opening: number;
          taken: number;
        }[];
      };
      eggs_in_stock: { Args: Record<PropertyKey, never>; Returns: number };
      farm_today: { Args: Record<PropertyKey, never>; Returns: string };
      flock_card: {
        Args: { p_flock: number };
        Returns: {
          broken: number;
          culls: number;
          day: string;
          eggs: number;
          feed_kg: number;
          medication: string;
          mortality: number;
          note: string;
          production: number;
          total_flock: number;
          week: number;
        }[];
      };
      has_role: { Args: { roles: Database['public']['Enums']['user_role'][] }; Returns: boolean };
      item_balance: { Args: { p_item: number }; Returns: number };
      log_sign_in: { Args: { p_by?: string; p_device: string; p_event: string; p_user: string }; Returns: undefined };
      login_codes: {
        Args: Record<PropertyKey, never>;
        Returns: {
          has_code: boolean;
          user_id: string;
        }[];
      };
      login_failed: { Args: { p_device: string; p_username: string; p_what?: string }; Returns: string };
      login_locked: { Args: { p_username: string }; Returns: string };
      move_birds: {
        Args: { p_birds: number; p_date: string; p_from: number; p_note: string; p_to: number };
        Returns: undefined;
      };
      period_summary: { Args: { p_from: string; p_to: string }; Returns: Json };
      price_sale_item: { Args: { p_item: number; p_price: number }; Returns: undefined };
      record_bird_change: {
        Args: {
          p_amount?: number;
          p_birds: number;
          p_buyer?: string;
          p_date: string;
          p_flock: number;
          p_kind: Database['public']['Enums']['bird_change_kind'];
          p_note?: string;
          p_reason?: string;
          p_to?: number;
        };
        Returns: number;
      };
      record_payment: {
        Args: {
          p_amount: number;
          p_customer: number;
          p_method: Database['public']['Enums']['pay_method'];
          p_reference: string;
          p_sale: number;
        };
        Returns: number;
      };
      release_sale: { Args: { p_override?: string; p_sale: number }; Returns: undefined };
      room_day: {
        Args: { p_date: string };
        Returns: {
          avg7: number;
          batch_code: string;
          bird_record: boolean;
          birds: number;
          block_code: string;
          broken: number;
          eggs: number;
          flock_id: number;
          mortality: number;
          production: number;
          room_code: string;
          room_id: number;
          slots_done: number;
          stage: Database['public']['Enums']['flock_stage'];
        }[];
      };
      sale_is_covered: { Args: { p_sale: number }; Returns: boolean };
      session_idle: { Args: { p_minutes: number }; Returns: boolean };
      session_state: { Args: { p_touch?: boolean }; Returns: string };
      vaccines_due: {
        Args: { p_date: string; p_days?: number };
        Returns: {
          block_code: string;
          due_date: string;
          flock_id: number;
          given_by: string;
          given_on: string;
          item_id: number;
          kind: Database['public']['Enums']['treatment_kind'];
          name: string;
          plan_id: number;
          room_code: string;
          route: string;
          status: string;
          treatment_id: number;
        }[];
      };
      void_sale: { Args: { p_reason: string; p_sale: number }; Returns: undefined };
      water_drops: {
        Args: { p_date: string };
        Returns: {
          d: string;
          tank: string;
          tank_id: number;
          used: number;
          usual: number;
        }[];
      };
    };
    Enums: {
      adjust_reason: 'opening' | 'bought_in' | 'damaged' | 'own_use' | 'count_correction';
      bird_change_kind: 'placed' | 'sold' | 'moved' | 'recount';
      flock_stage: 'brooding' | 'growing' | 'laying';
      item_category: 'feed' | 'medicine' | 'vaccine' | 'vitamin' | 'packaging' | 'other';
      move_direction: 'in' | 'out' | 'adjust';
      pay_method: 'cash' | 'momo' | 'bank' | 'cheque';
      pay_status: 'reported' | 'confirmed' | 'rejected';
      room_status: 'occupied' | 'empty' | 'cleaning';
      sale_purpose: 'sale' | 'loan' | 'gift' | 'farm_expense';
      sale_status: 'awaiting_payment' | 'released' | 'void';
      treatment_kind: 'medication' | 'vaccine' | 'vitamin' | 'plain_water';
      user_role: 'admin' | 'staff';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    keyof (DefaultSchema['Tables'] & DefaultSchema['Views']) | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      adjust_reason: ['opening', 'bought_in', 'damaged', 'own_use', 'count_correction'],
      bird_change_kind: ['placed', 'sold', 'moved', 'recount'],
      flock_stage: ['brooding', 'growing', 'laying'],
      item_category: ['feed', 'medicine', 'vaccine', 'vitamin', 'packaging', 'other'],
      move_direction: ['in', 'out', 'adjust'],
      pay_method: ['cash', 'momo', 'bank', 'cheque'],
      pay_status: ['reported', 'confirmed', 'rejected'],
      room_status: ['occupied', 'empty', 'cleaning'],
      sale_purpose: ['sale', 'loan', 'gift', 'farm_expense'],
      sale_status: ['awaiting_payment', 'released', 'void'],
      treatment_kind: ['medication', 'vaccine', 'vitamin', 'plain_water'],
      user_role: ['admin', 'staff'],
    },
  },
} as const;
