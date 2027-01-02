export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      admin_notifications: {
        Row: {
          id: string;
          recipient_id: string;
          event_key: string;
          event_type: string;
          entity_type: string;
          entity_id: string;
          title: string;
          description: string;
          created_at: string;
          read_at: string | null;
        };
        Insert: {
          id?: string;
          recipient_id: string;
          event_key: string;
          event_type: string;
          entity_type: string;
          entity_id: string;
          title: string;
          description: string;
          created_at?: string;
          read_at?: string | null;
        };
        Update: { read_at?: string | null };
        Relationships: [];
      };
      customer_notifications: {
        Row: {
          id: string;
          recipient_id: string;
          event_key: string;
          entity_type: string;
          entity_id: string;
          title: string;
          created_at: string;
          read_at: string | null;
        };
        Insert: {
          id?: string;
          recipient_id: string;
          event_key: string;
          entity_type: string;
          entity_id: string;
          title: string;
          created_at?: string;
          read_at?: string | null;
        };
        Update: { read_at?: string | null };
        Relationships: [];
      };
      activity_logs: {
        Row: {
          action: string;
          actor_email: string | null;
          actor_id: string | null;
          created_at: string;
          details: Json | null;
          entity_id: string | null;
          entity_ref: string | null;
          entity_type: string;
          id: string;
        };
        Insert: {
          action: string;
          actor_email?: string | null;
          actor_id?: string | null;
          created_at?: string;
          details?: Json | null;
          entity_id?: string | null;
          entity_ref?: string | null;
          entity_type: string;
          id?: string;
        };
        Update: {
          action?: string;
          actor_email?: string | null;
          actor_id?: string | null;
          created_at?: string;
          details?: Json | null;
          entity_id?: string | null;
          entity_ref?: string | null;
          entity_type?: string;
          id?: string;
        };
        Relationships: [];
      };
      business_settings: {
        Row: {
          about_text: string | null;
          address: string | null;
          business_name: string;
          call_phone: string;
          email: string;
          id: number;
          photo_shoot_charge: number;
          updated_at: string;
          whatsapp_phone: string;
        };
        Insert: {
          about_text?: string | null;
          address?: string | null;
          business_name?: string;
          call_phone?: string;
          email?: string;
          id?: number;
          photo_shoot_charge?: number;
          updated_at?: string;
          whatsapp_phone?: string;
        };
        Update: {
          about_text?: string | null;
          address?: string | null;
          business_name?: string;
          call_phone?: string;
          email?: string;
          id?: number;
          photo_shoot_charge?: number;
          updated_at?: string;
          whatsapp_phone?: string;
        };
        Relationships: [];
      };
      buyer_profiles: {
        Row: {
          user_id: string;
          email: string;
          full_name: string;
          phone: string;
          must_change_password: boolean;
          created_at: string;
        };
        Insert: never;
        Update: { full_name?: string; phone?: string };
        Relationships: [];
      };
      buyer_favourites: {
        Row: { buyer_id: string; property_id: string; created_at: string };
        Insert: { buyer_id: string; property_id: string };
        Update: never;
        Relationships: [];
      };
      password_resets: {
        Row: { id: string; target: string; verified_by: string; state: string };
        Insert: { target: string; verified_by: string };
        Update: { state: string };
        Relationships: [];
      };
      enquiries: {
        Row: {
          buyer_id: string | null;
          property_ref: string | null;
          created_at: string;
          email: string | null;
          id: string;
          kind: string;
          message: string | null;
          name: string;
          notes: string | null;
          phone: string;
          property_id: string | null;
          ref_code: string | null;
          source: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          email?: string | null;
          id?: string;
          kind?: string;
          message?: string | null;
          name: string;
          notes?: string | null;
          phone: string;
          property_id?: string | null;
          ref_code?: string | null;
          source?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string | null;
          id?: string;
          kind?: string;
          message?: string | null;
          name?: string;
          notes?: string | null;
          phone?: string;
          property_id?: string | null;
          ref_code?: string | null;
          source?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "enquiries_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
        ];
      };
      listing_packages: {
        Row: {
          created_at: string;
          description: string | null;
          duration_days: number;
          features: string[];
          id: string;
          includes_photo_shoot: boolean;
          is_active: boolean;
          name: string;
          price: number;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          description?: string | null;
          duration_days?: number;
          features?: string[];
          id?: string;
          includes_photo_shoot?: boolean;
          is_active?: boolean;
          name: string;
          price?: number;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          duration_days?: number;
          features?: string[];
          id?: string;
          includes_photo_shoot?: boolean;
          is_active?: boolean;
          name?: string;
          price?: number;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          amount: number;
          application_id: string | null;
          created_at: string;
          id: string;
          method: string;
          notes: string | null;
          paid_on: string | null;
          payer_name: string | null;
          photo_shoot_id: string | null;
          purpose: string;
          ref_code: string | null;
          reference_no: string | null;
          status: string;
          updated_at: string;
          verified_at: string | null;
        };
        Insert: {
          amount: number;
          application_id?: string | null;
          created_at?: string;
          id?: string;
          method?: string;
          notes?: string | null;
          paid_on?: string | null;
          payer_name?: string | null;
          photo_shoot_id?: string | null;
          purpose?: string;
          ref_code?: string | null;
          reference_no?: string | null;
          status?: string;
          updated_at?: string;
          verified_at?: string | null;
        };
        Update: {
          amount?: number;
          application_id?: string | null;
          created_at?: string;
          id?: string;
          method?: string;
          notes?: string | null;
          paid_on?: string | null;
          payer_name?: string | null;
          photo_shoot_id?: string | null;
          purpose?: string;
          ref_code?: string | null;
          reference_no?: string | null;
          status?: string;
          updated_at?: string;
          verified_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pay_shoot_fk";
            columns: ["photo_shoot_id"];
            isOneToOne: false;
            referencedRelation: "photo_shoots";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "seller_applications";
            referencedColumns: ["id"];
          },
        ];
      };
      photo_shoots: {
        Row: {
          address: string | null;
          application_id: string | null;
          charge: number;
          contact_name: string;
          contact_phone: string;
          created_at: string;
          id: string;
          notes: string | null;
          payment_id: string | null;
          payment_status: string;
          property_id: string | null;
          ref_code: string | null;
          scheduled_date: string | null;
          scheduled_time: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          address?: string | null;
          application_id?: string | null;
          charge?: number;
          contact_name: string;
          contact_phone: string;
          created_at?: string;
          id?: string;
          notes?: string | null;
          payment_id?: string | null;
          payment_status?: string;
          property_id?: string | null;
          ref_code?: string | null;
          scheduled_date?: string | null;
          scheduled_time?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          application_id?: string | null;
          charge?: number;
          contact_name?: string;
          contact_phone?: string;
          created_at?: string;
          id?: string;
          notes?: string | null;
          payment_id?: string | null;
          payment_status?: string;
          property_id?: string | null;
          ref_code?: string | null;
          scheduled_date?: string | null;
          scheduled_time?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "photo_shoots_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: false;
            referencedRelation: "seller_applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "photo_shoots_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "photo_shoots_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
        ];
      };
      properties: {
        Row: {
          address: string | null;
          amenities: string[];
          application_id: string | null;
          bhk: string | null;
          builtup_area: number | null;
          carpet_area: number | null;
          category: string;
          city: string;
          created_at: string;
          deposit: number | null;
          description: string | null;
          facing: string | null;
          featured: boolean;
          floor_number: number | null;
          furnishing: string | null;
          id: string;
          interest_count: number;
          landmarks: Json;
          public_latitude: number | null;
          public_longitude: number | null;
          latitude: number | null;
          locality: string;
          longitude: number | null;
          maintenance: number | null;
          owner_email: string | null;
          owner_name: string | null;
          owner_phone: string | null;
          parking: string | null;
          photo_metadata: Json;
          photos: string[];
          possession_status: string | null;
          price: number;
          negotiated_price: number | null;
          deleted_at: string | null;
          price_negotiable: boolean;
          listing_terms: Json;
          private_pricing: Json;
          visit_availability: Json;
          project_name: string | null;
          property_age: string | null;
          property_type: string;
          published_at: string | null;
          purpose: string;
          ref_code: string | null;
          slug: string;
          source_type: string;
          seller_user_id: string | null;
          seller_contact_id: string;
          status: string;
          title: string;
          total_floors: number | null;
          updated_at: string;
          video_url: string | null;
        };
        Insert: {
          address?: string | null;
          amenities?: string[];
          application_id?: string | null;
          bhk?: string | null;
          builtup_area?: number | null;
          carpet_area?: number | null;
          category?: string;
          city?: string;
          created_at?: string;
          deposit?: number | null;
          description?: string | null;
          facing?: string | null;
          featured?: boolean;
          floor_number?: number | null;
          furnishing?: string | null;
          id?: string;
          interest_count?: number;
          landmarks?: Json;
          latitude?: number | null;
          locality?: string;
          longitude?: number | null;
          maintenance?: number | null;
          owner_email?: string | null;
          owner_name?: string | null;
          owner_phone?: string | null;
          parking?: string | null;
          photo_metadata?: Json;
          photos?: string[];
          possession_status?: string | null;
          price?: number;
          negotiated_price?: number | null;
          deleted_at?: string | null;
          price_negotiable?: boolean;
          listing_terms?: Json;
          private_pricing?: Json;
          visit_availability?: Json;
          project_name?: string | null;
          property_age?: string | null;
          property_type: string;
          published_at?: string | null;
          purpose?: string;
          ref_code?: string | null;
          slug: string;
          source_type?: string;
          seller_user_id?: string | null;
          seller_contact_id?: string;
          status?: string;
          title: string;
          total_floors?: number | null;
          updated_at?: string;
          video_url?: string | null;
        };
        Update: {
          address?: string | null;
          amenities?: string[];
          application_id?: string | null;
          bhk?: string | null;
          builtup_area?: number | null;
          carpet_area?: number | null;
          category?: string;
          city?: string;
          created_at?: string;
          deposit?: number | null;
          description?: string | null;
          facing?: string | null;
          featured?: boolean;
          floor_number?: number | null;
          furnishing?: string | null;
          id?: string;
          interest_count?: number;
          landmarks?: Json;
          latitude?: number | null;
          locality?: string;
          longitude?: number | null;
          maintenance?: number | null;
          owner_email?: string | null;
          owner_name?: string | null;
          owner_phone?: string | null;
          parking?: string | null;
          photo_metadata?: Json;
          photos?: string[];
          possession_status?: string | null;
          price?: number;
          negotiated_price?: number | null;
          deleted_at?: string | null;
          price_negotiable?: boolean;
          listing_terms?: Json;
          private_pricing?: Json;
          visit_availability?: Json;
          project_name?: string | null;
          property_age?: string | null;
          property_type?: string;
          published_at?: string | null;
          purpose?: string;
          ref_code?: string | null;
          slug?: string;
          source_type?: string;
          seller_user_id?: string | null;
          seller_contact_id?: string;
          status?: string;
          title?: string;
          total_floors?: number | null;
          updated_at?: string;
          video_url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "properties_application_id_fkey";
            columns: ["application_id"];
            isOneToOne: true;
            referencedRelation: "seller_applications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "properties_seller_contact_id_fkey";
            columns: ["seller_contact_id"];
            isOneToOne: false;
            referencedRelation: "seller_contacts";
            referencedColumns: ["id"];
          },
        ];
      };
      ref_counters: {
        Row: {
          last_value: number;
          prefix: string;
        };
        Insert: {
          last_value?: number;
          prefix: string;
        };
        Update: {
          last_value?: number;
          prefix?: string;
        };
        Relationships: [];
      };
      seller_applications: {
        Row: {
          admin_notes: string | null;
          category: string;
          city: string | null;
          created_at: string;
          details: Json;
          expected_price: number | null;
          id: string;
          locality: string | null;
          owner_email: string | null;
          owner_name: string;
          owner_phone: string;
          owner_whatsapp: string | null;
          owner_user_id: string | null;
          seller_contact_id: string;
          package_id: string | null;
          package_snapshot: Json | null;
          photo_paths: string[];
          photo_shoot_requested: boolean;
          property_id: string | null;
          property_type: string;
          purpose: string;
          ref_code: string | null;
          status: string;
          title: string;
          updated_at: string;
        };
        Insert: {
          admin_notes?: string | null;
          category: string;
          city?: string | null;
          created_at?: string;
          details?: Json;
          expected_price?: number | null;
          id?: string;
          locality?: string | null;
          owner_email?: string | null;
          owner_name: string;
          owner_phone: string;
          owner_whatsapp?: string | null;
          owner_user_id?: string | null;
          seller_contact_id: string;
          package_id?: string | null;
          package_snapshot?: Json | null;
          photo_paths?: string[];
          photo_shoot_requested?: boolean;
          property_id?: string | null;
          property_type: string;
          purpose: string;
          ref_code?: string | null;
          status?: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          admin_notes?: string | null;
          category?: string;
          city?: string | null;
          created_at?: string;
          details?: Json;
          expected_price?: number | null;
          id?: string;
          locality?: string | null;
          owner_email?: string | null;
          owner_name?: string;
          owner_phone?: string;
          owner_whatsapp?: string | null;
          owner_user_id?: string | null;
          seller_contact_id?: string;
          package_id?: string | null;
          package_snapshot?: Json | null;
          photo_paths?: string[];
          photo_shoot_requested?: boolean;
          property_id?: string | null;
          property_type?: string;
          purpose?: string;
          ref_code?: string | null;
          status?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "seller_applications_seller_contact_id_fkey";
            columns: ["seller_contact_id"];
            isOneToOne: false;
            referencedRelation: "seller_contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "app_property_fk";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "seller_applications_package_id_fkey";
            columns: ["package_id"];
            isOneToOne: false;
            referencedRelation: "listing_packages";
            referencedColumns: ["id"];
          },
        ];
      };
      seller_profiles: {
        Row: {
          address: string | null;
          alternate_phone: string | null;
          created_at: string;
          email: string;
          full_name: string;
          must_change_password: boolean;
          phone: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          address?: string | null;
          alternate_phone?: string | null;
          created_at?: string;
          email: string;
          full_name?: string;
          must_change_password?: boolean;
          phone?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          address?: string | null;
          alternate_phone?: string | null;
          created_at?: string;
          email?: string;
          full_name?: string;
          must_change_password?: boolean;
          phone?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      seller_contacts: {
        Row: {
          address: string | null;
          alternate_phone: string | null;
          auth_user_id: string | null;
          created_at: string;
          email: string | null;
          full_name: string;
          id: string;
          phone: string | null;
          updated_at: string;
          whatsapp: string | null;
        };
        Insert: {
          address?: string | null;
          alternate_phone?: string | null;
          auth_user_id?: string | null;
          created_at?: string;
          email?: string | null;
          full_name: string;
          id?: string;
          phone?: string | null;
          updated_at?: string;
          whatsapp?: string | null;
        };
        Update: {
          address?: string | null;
          alternate_phone?: string | null;
          auth_user_id?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id?: string;
          phone?: string | null;
          updated_at?: string;
          whatsapp?: string | null;
        };
        Relationships: [];
      };
      site_visits: {
        Row: {
          confirmed_date: string | null;
          confirmed_time: string | null;
          created_at: string;
          email: string | null;
          id: string;
          message: string | null;
          name: string;
          notes: string | null;
          phone: string;
          property_id: string | null;
          ref_code: string | null;
          requested_date: string;
          requested_time: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          confirmed_date?: string | null;
          confirmed_time?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          message?: string | null;
          name: string;
          notes?: string | null;
          phone: string;
          property_id?: string | null;
          ref_code?: string | null;
          requested_date: string;
          requested_time?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          confirmed_date?: string | null;
          confirmed_time?: string | null;
          created_at?: string;
          email?: string | null;
          id?: string;
          message?: string | null;
          name?: string;
          notes?: string | null;
          phone?: string;
          property_id?: string | null;
          ref_code?: string | null;
          requested_date?: string;
          requested_time?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "site_visits_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_attest_property_terms: {
        Args: { property: string; terms_version: string; accepted_terms: boolean; source: string };
        Returns: undefined;
      };
      admin_nimra_email_acknowledgements: { Args: { acceptances: string[] }; Returns: Json };
      admin_record_nimra_email_acknowledgement: {
        Args: {
          acceptance: string;
          received: string;
          subject: string;
          evidence: string;
          explicit_reply: boolean;
        };
        Returns: string;
      };
      admin_listing_publication_consent: { Args: { property: string }; Returns: boolean };
      admin_nimra_terms: { Args: { record_kind: string; record_id: string }; Returns: Json };
      submit_seller_application_with_terms: {
        Args: { _data: Json; terms_version: string; accepted_terms: boolean };
        Returns: string;
      };
      resubmit_seller_application_with_terms: {
        Args: { application: string; _data: Json; terms_version: string; accepted_terms: boolean };
        Returns: string;
      };
      save_revision_with_terms: {
        Args: {
          pid: string;
          expected: string | null;
          listed_at: string;
          proposed: Json;
          submit_review: boolean;
          restart: boolean;
          terms_version: string;
          accepted_terms: boolean;
        };
        Returns: undefined;
      };
      submit_concierge_owner_review_with_terms: {
        Args: {
          review: string;
          token: string | null;
          patch: Json;
          notes: string;
          permission: boolean;
          expected_revision: number;
          terms_version: string;
          accepted_terms: boolean;
        };
        Returns: undefined;
      };
      request_guided_visit_slots_with_terms: {
        Args: {
          selections: Json;
          request_key: string;
          remarks: string;
          terms_version: string;
          accepted_terms: boolean;
        };
        Returns: Json;
      };
      submit_concierge_visit_slots_with_terms: {
        Args: {
          requirement: string;
          collection: string | null;
          token: string | null;
          access_secret: string | null;
          selections: Json;
          request_key: string;
          contact_confirmed: boolean;
          terms_version: string;
          accepted_terms: boolean;
          assisted: boolean;
        };
        Returns: Json;
      };
      admin_add_guided_visit_with_terms: {
        Args: {
          requirement: string;
          property: string;
          visit_date: string;
          visit_time: string;
          reason: string;
          terms_version: string;
          accepted_terms: boolean;
        };
        Returns: Json;
      };
      save_revision: {
        Args: {
          pid: string;
          expected: string | null;
          listed_at: string;
          proposed: Json;
          submit_review: boolean;
          restart: boolean;
        };
        Returns: undefined;
      };
      pending_revisions: { Args: never; Returns: Json };
      review_revision: {
        Args: { pid: string; expected: string; decision: string; note: string };
        Returns: undefined;
      };
      property_activity: {
        Args: { pid: string; event_type?: string; token?: string };
        Returns: Json;
      };
      calendar_items: { Args: never; Returns: Json };
      property_visit_quote: { Args: { property: string }; Returns: Json };
      public_service_catalogue: {
        Args: Record<PropertyKey, never>;
        Returns: { code: string; title: string; description: string; fee_paise: number | null }[];
      };
      public_owner_services: {
        Args: Record<PropertyKey, never>;
        Returns: { code: string; title: string; description: string }[];
      };
      preview_managed_visit: { Args: { itinerary: string[] }; Returns: Json };
      property_visit_quotes: { Args: { properties: string[] }; Returns: Json };
      verify_property_distance: {
        Args: { property: string; kilometres: number; override_paise?: number; reason?: string };
        Returns: undefined;
      };
      request_managed_visit: {
        Args: {
          itinerary: string[];
          preferred_date: string;
          preferred_time: string;
          request_key: string;
          remarks?: string;
        };
        Returns: string;
      };
      submit_concierge_requirement: {
        Args: { form: Json; request_key: string; access_secret: string };
        Returns: Json;
      };
      concierge_requirement_status: {
        Args: { requirement: string; access_secret?: string | null };
        Returns: Json;
      };
      my_concierge_requirements: { Args: never; Returns: Json };
      admin_cancel_closed_concierge_deal: {
        Args: { deal: string; cancelled: string; reason: string };
        Returns: undefined;
      };
      admin_record_deal_cancellation_responsibility: {
        Args: { deal: string; responsible_party: string; evidence: string };
        Returns: undefined;
      };
      record_concierge_deal_token: {
        Args: { deal: string; evidence: string; confirmed: string };
        Returns: undefined;
      };
      record_concierge_token_brokerage: {
        Args: {
          deal: string;
          party: string;
          paid_paise: number;
          reference: string;
          received: string;
        };
        Returns: undefined;
      };
      review_concierge_token_refund: {
        Args: {
          deal: string;
          party: string;
          category: string;
          reason: string;
          evidence: string;
          retain_paise: number;
        };
        Returns: undefined;
      };
      record_concierge_token_refund: {
        Args: { deal: string; party: string; reference: string; refunded: string };
        Returns: undefined;
      };
      concierge_deal_terms: { Args: { deal: string }; Returns: Json };
      accept_concierge_deal_terms: {
        Args: { deal: string; version: string; accepted: boolean };
        Returns: undefined;
      };
      prepare_concierge_deal: {
        Args: {
          requirement: string;
          property: string;
          consideration_paise: number;
          version: string;
          terms: string;
          rental_offer?: string;
        };
        Returns: string;
      };
      record_concierge_deal_agreement: {
        Args: { deal: string; party: string; evidence: string; accepted_at: string };
        Returns: undefined;
      };
      resolve_concierge_deal: {
        Args: { deal: string; outcome: string; closed: string | null; notes: string };
        Returns: string | null;
      };
      admin_concierge_deals: { Args: { requirement: string }; Returns: Json };
      prepare_concierge_listing_review: {
        Args: { property: string; verification: string };
        Returns: Json;
      };
      admin_concierge_listing_status: { Args: { property: string }; Returns: Json };
      admin_get_concierge_listing_review_link: {
        Args: { property: string; expected_review: string; prepare_legacy: boolean };
        Returns: Json;
      };
      admin_refresh_concierge_listing_review: { Args: { property: string }; Returns: number };
      submit_concierge_owner_review_versioned: {
        Args: {
          review: string;
          token: string | null;
          patch: Json;
          notes: string;
          permission: boolean;
          expected_revision: number;
        };
        Returns: undefined;
      };
      respond_concierge_listing_review_versioned: {
        Args: {
          review: string;
          token: string | null;
          response: string;
          corrections: string;
          expected_revision: number;
        };
        Returns: undefined;
      };
      attach_concierge_review_photo_versioned: {
        Args: {
          review: string;
          token: string | null;
          object_path: string;
          photo_category: string;
          expected_revision: number;
        };
        Returns: Json;
      };
      categorize_concierge_review_photo_versioned: {
        Args: {
          review: string;
          token: string | null;
          object_path: string;
          photo_category: string;
          expected_revision: number;
        };
        Returns: number;
      };
      remove_concierge_review_photo_versioned: {
        Args: {
          review: string;
          token: string | null;
          object_path: string;
          expected_revision: number;
        };
        Returns: number;
      };
      can_attach_concierge_review_photo: {
        Args: { review: string; token: string | null };
        Returns: boolean;
      };
      attach_concierge_review_photo: {
        Args: { review: string; token: string; object_path: string };
        Returns: number;
      };
      concierge_review_walkthrough_paths: {
        Args: { review: string; token: string };
        Returns: Json;
      };
      authenticated_concierge_review_walkthrough_paths: { Args: { review: string }; Returns: Json };
      remove_concierge_review_photo: {
        Args: { review: string; token: string; object_path: string };
        Returns: undefined;
      };
      authenticated_concierge_review_photo_paths: { Args: { review: string }; Returns: Json };
      concierge_review_photo_paths: { Args: { review: string; token: string }; Returns: Json };
      set_concierge_review_photo_category: {
        Args: { review: string; token: string; object_path: string; photo_category: string };
        Returns: undefined;
      };
      attach_categorized_concierge_review_photo: {
        Args: { review: string; token: string; object_path: string; photo_category: string };
        Returns: number;
      };
      listing_photo_used: { Args: { object_path: string }; Returns: boolean };
      admin_prepare_owner_account_invite: {
        Args: { contact: string; verified: boolean };
        Returns: Json;
      };
      admin_revoke_owner_account_invite: { Args: { contact: string }; Returns: undefined };
      admin_owner_records: {
        Args: never;
        Returns: {
          id: string;
          auth_user_id: string | null;
          email: string | null;
          full_name: string;
          phone: string | null;
          alternate_phone: string | null;
          address: string | null;
          must_change_password: boolean;
          created_at: string;
          listing_count: number;
          is_active: boolean;
        }[];
      };
      admin_update_owner_record: {
        Args: {
          target: string;
          owner_name: string;
          owner_email: string;
          owner_phone: string;
          owner_alternate_phone: string;
          owner_address: string;
        };
        Returns: undefined;
      };
      admin_create_owner_contact: {
        Args: {
          owner_name: string;
          owner_email: string;
          owner_phone: string;
          owner_alternate_phone: string;
          owner_address: string;
        };
        Returns: string;
      };
      admin_set_owner_active: { Args: { target: string; active: boolean }; Returns: undefined };
      admin_owner_delete_blocker: { Args: { target: string }; Returns: string | null };
      admin_delete_owner_record: {
        Args: { target: string; confirmation: string };
        Returns: undefined;
      };
      owner_account_active: { Args: { account: string }; Returns: boolean };
      admin_edit_owner_contact: {
        Args: { contact: string; owner_name: string; owner_email: string; owner_phone: string };
        Returns: undefined;
      };
      owner_account_invite_available: {
        Args: { invite: string; token: string; email: string };
        Returns: boolean;
      };
      claim_owner_account_invite: { Args: { invite: string; token: string }; Returns: undefined };
      open_concierge_listing_review: {
        Args: { review: string; token?: string | null };
        Returns: Json;
      };
      submit_concierge_owner_review: {
        Args: {
          review: string;
          token: string | null;
          patch: Json;
          notes: string;
          permission: boolean;
        };
        Returns: undefined;
      };
      edit_concierge_listing_review: {
        Args: { review: string; token: string | null; patch: Json; notes?: string };
        Returns: undefined;
      };
      respond_concierge_listing_review: {
        Args: { review: string; token: string | null; response: string; corrections?: string };
        Returns: undefined;
      };
      submit_concierge_services: {
        Args: { form: Json; request_key: string; access_secret: string };
        Returns: Json;
      };
      concierge_service_payment: { Args: { quote: string }; Returns: Json };
      submit_concierge_service_proof: {
        Args: { quote: string; transaction_reference: string; screenshot: string };
        Returns: string;
      };
      review_concierge_service_receipt: {
        Args: {
          receipt: string;
          received: boolean;
          actual_amount: number | null;
          actual_reference: string | null;
          note: string;
        };
        Returns: undefined;
      };
      open_concierge_service: { Args: { request: string; token?: string | null }; Returns: Json };
      admin_concierge_service_queue: { Args: never; Returns: Json };
      admin_service_share_link: { Args: { request: string }; Returns: string };
      admin_issue_concierge_service_link: { Args: { request: string }; Returns: Json };
      admin_offer_concierge_service: {
        Args: { line: string; scope: string; fee_paise: number };
        Returns: undefined;
      };
      respond_concierge_service: {
        Args: { quote: string; token: string | null; response: string; notes?: string };
        Returns: undefined;
      };
      concierge_appointment_view: {
        Args: { appointment: string; token?: string | null; access_secret?: string | null };
        Returns: Json;
      };
      respond_concierge_appointment: {
        Args: {
          appointment: string;
          version: string;
          operation: string;
          token: string | null;
          access_secret: string | null;
          explanation: string | null;
          keep_original: boolean | null;
        };
        Returns: undefined;
      };
      admin_link_concierge_contact: {
        Args: { contact: string; account: string; verification: string };
        Returns: undefined;
      };
      prepare_concierge_intake: { Args: { contact: string; channel: string }; Returns: Json };
      revoke_concierge_intake: { Args: { link: string }; Returns: undefined };
      concierge_intake_link_available: { Args: { link: string; token: string }; Returns: boolean };
      submit_concierge_linked_intake: {
        Args: {
          link: string;
          token: string;
          criteria: Json;
          request_key: string;
          access_secret: string;
          consent: boolean;
        };
        Returns: Json;
      };
      admin_mark_concierge_follow_up: { Args: { requirement: string }; Returns: undefined };
      admin_concierge_detail: { Args: { requirement: string }; Returns: Json };
      update_concierge_criteria: {
        Args: { requirement: string; criteria: Json; access_secret?: string | null };
        Returns: undefined;
      };
      admin_concierge_queue: { Args: never; Returns: Json };
      admin_verify_concierge_contact: {
        Args: { contact: string; checks: string };
        Returns: undefined;
      };
      admin_concierge_matches: { Args: { requirement: string }; Returns: Json };
      admin_publish_concierge_collection: {
        Args: { requirement: string; properties: string[] };
        Returns: Json;
      };
      admin_manage_concierge_collection: {
        Args: { collection: string; operation: string };
        Returns: undefined;
      };
      open_concierge_collection: {
        Args: { collection: string; token?: string | null; access_secret?: string | null };
        Returns: Json;
      };
      submit_concierge_visit: {
        Args: {
          requirement: string;
          collection: string | null;
          token: string | null;
          access_secret: string | null;
          itinerary: string[];
          preferred_date: string;
          preferred_time: string;
          request_key: string;
          contact_confirmed: boolean;
        };
        Returns: string;
      };
      add_concierge_stop: {
        Args: {
          appointment: string;
          version: string;
          property: string;
          starts_at: string;
          reason: string;
          seeker_consent: string;
          owner_confirmation: string;
        };
        Returns: undefined;
      };
      issue_concierge_feedback_link: { Args: { appointment: string }; Returns: string };
      admin_record_concierge_stop: {
        Args: { appointment: string; property: string; outcome: string; notes?: string };
        Returns: undefined;
      };
      admin_concierge_visit: { Args: { appointment: string }; Returns: Json };
      concierge_feedback_stops: {
        Args: { appointment: string; token?: string | null; access_secret?: string | null };
        Returns: Json;
      };
      save_concierge_feedback: {
        Args: {
          stop: string;
          response: string;
          comment: string;
          token?: string | null;
          access_secret?: string | null;
        };
        Returns: undefined;
      };
      customer_cancel_guided_visit: {
        Args: {
          appointment: string;
          token?: string | null;
          access_secret?: string | null;
          reason?: string | null;
        };
        Returns: undefined;
      };
      guided_visit_slots: {
        Args: { property: string; visit_date: string; exclude_appointment?: string | null };
        Returns: Json;
      };
      request_guided_visit_slots: {
        Args: { selections: Json; request_key: string; remarks?: string | null };
        Returns: Json;
      };
      submit_concierge_visit_slots: {
        Args: {
          requirement: string;
          collection: string | null;
          token: string | null;
          access_secret: string | null;
          selections: Json;
          request_key: string;
          contact_confirmed: boolean;
        };
        Returns: Json;
      };
      admin_add_guided_visit: {
        Args: {
          requirement: string;
          property: string;
          visit_date: string;
          visit_time: string;
          reason: string;
        };
        Returns: Json;
      };
      admin_guided_visit_capacity: { Args: { capacity?: number | null }; Returns: number };
      admin_visit_operations: { Args: { appointment?: string | null }; Returns: Json };
      admin_visit_operation_action: {
        Args: {
          appointment: string;
          operation: string;
          visit_date?: string | null;
          visit_time?: string | null;
          reason?: string | null;
          assessment?: string | null;
          follow_up_date?: string | null;
          notes?: string | null;
          actual_response?: string | null;
          response_comment?: string | null;
        };
        Returns: undefined;
      };
      request_free_guided_visit: {
        Args: {
          itinerary: string[];
          preferred_date: string;
          preferred_time: string;
          request_key: string;
          remarks?: string;
        };
        Returns: string;
      };
      managed_visit_terms: { Args: { appointment: string }; Returns: Json };
      accept_managed_visit: {
        Args: {
          appointment: string;
          proposal_version: string;
          acknowledged_version: string;
          acknowledged_fee_paise: number;
        };
        Returns: string;
      };
      managed_visit_itinerary: { Args: { appointment?: string }; Returns: Json };
      approve_managed_visit_group: {
        Args: { appointment: string; reason: string };
        Returns: undefined;
      };
      respond_to_managed_visit_stop: {
        Args: { appointment: string; stop_position: number; version: string; available: boolean };
        Returns: undefined;
      };
      managed_visit_payment_status: { Args: { appointment: string }; Returns: Json };
      submit_managed_visit_payment: {
        Args: { acceptance: string; reference: string; screenshot: string };
        Returns: undefined;
      };
      review_managed_visit_payment_with_evidence: {
        Args: {
          acceptance: string;
          received: boolean;
          receipt: string;
          received_at: string | null;
          note: string;
          cash_exception?: boolean;
          receipt_checked?: boolean;
        };
        Returns: undefined;
      };
      visit_checkout_config: { Args: never; Returns: Json };
      save_visit_checkout_config: { Args: { config: Json }; Returns: undefined };
      mark_managed_visit_travel: {
        Args: { appointment: string; appointment_version: string };
        Returns: undefined;
      };
      complete_managed_visit_refund: {
        Args: { acceptance: string; reference: string; note: string };
        Returns: undefined;
      };
      managed_visit_cancellation_status: { Args: { appointment: string }; Returns: Json };
      review_managed_visit_quote: {
        Args: { appointment: string; override_paise: number | null; reason: string };
        Returns: number;
      };
      brokerage_settlement_context: { Args: { appointment: string }; Returns: Json };
      close_brokerage_settlement: {
        Args: {
          property: string;
          seeker: string;
          kind: string;
          value_paise: number;
          base_rent: number | null;
          closed: string;
          accepted_booking: string;
          eligible_payments: string[];
          notes: string;
        };
        Returns: string;
      };
      record_brokerage_receipt: {
        Args: {
          settlement: string;
          party: string;
          paid_paise: number;
          reference: string;
          received: string;
        };
        Returns: undefined;
      };
      admin_financial_page: {
        Args: { criteria: Json; start_at?: number; page_size?: number };
        Returns: Json;
      };
      admin_financial_operations: { Args: never; Returns: Json };
      admin_operational_holds: { Args: never; Returns: Json };
      owner_service_catalogue: { Args: never; Returns: Json };
      owner_service_records: { Args: { appointment?: string }; Returns: Json };
      request_owner_service: {
        Args: { service: string; property: string | null; notes: string };
        Returns: string;
      };
      manage_owner_service_request: {
        Args: {
          request: string;
          next_status: string;
          price_paise: number | null;
          response: string;
        };
        Returns: undefined;
      };
      manage_owner_service: {
        Args: {
          service: string;
          enabled: boolean;
          description: string;
          price_paise: number | null;
        };
        Returns: undefined;
      };
      owner_listing_terms: { Args: never; Returns: Json };
      manage_owner_listing_terms: {
        Args: { version: string; agreement: string };
        Returns: undefined;
      };
      accept_owner_listing_terms: { Args: { version: string }; Returns: undefined };
      visit_operating_policy: { Args: never; Returns: Json };
      save_free_visit_schedule: { Args: { policy: Json }; Returns: undefined };
      save_visit_operating_policy: { Args: { policy: Json }; Returns: undefined };
      admin_appointment_register: { Args: never; Returns: Json };
      propose_appointment_exception: {
        Args: {
          appointment: string;
          version: string;
          start_at: string;
          minutes: number;
          reason: string;
        };
        Returns: undefined;
      };
      owner_photoshoot_checkout: { Args: { appointment: string }; Returns: Json };
      offer_owner_photoshoot_charge: {
        Args: { appointment: string; travel: number; note: string };
        Returns: undefined;
      };
      accept_owner_photoshoot_charge: {
        Args: { appointment: string; quote_version: string };
        Returns: undefined;
      };
      submit_owner_photoshoot_payment: {
        Args: { appointment: string; reference: string };
        Returns: undefined;
      };
      review_owner_photoshoot_payment: {
        Args: { appointment: string; received: boolean; reference: string; note: string };
        Returns: undefined;
      };
      request_managed_visit_rebooking: {
        Args: { appointment: string; appointment_version: string };
        Returns: undefined;
      };
      admin_repeated_free_no_shows: { Args: never; Returns: Json };
      offer_managed_visit_itinerary_change: {
        Args: {
          appointment: string;
          appointment_version: string;
          references_text: string;
          reason: string;
        };
        Returns: string;
      };
      current_managed_visit_itinerary_change: { Args: { appointment: string }; Returns: Json };
      accept_managed_visit_itinerary_change: {
        Args: { offer: string; fee_paise: number };
        Returns: undefined;
      };
      can_submit_walkthrough: { Args: { property: string }; Returns: boolean };
      register_verified_walkthrough: {
        Args: {
          property: string;
          actor: string;
          object_path: string;
          duration_ms: number;
          byte_size: number;
        };
        Returns: string;
      };
      review_property_walkthrough: {
        Args: { walkthrough: string; approved: boolean; reason: string };
        Returns: undefined;
      };
      property_walkthrough_review: { Args: { property: string }; Returns: Json };
      published_walkthrough_path: { Args: { property: string }; Returns: string | null };
      my_visit_brokerage: { Args: never; Returns: Json };
      admin_daily_operation_counts: { Args: never; Returns: Json };
      admin_appointment_followups: { Args: { appointment?: string }; Returns: Json };
      add_appointment_followup: {
        Args: { appointment: string; due: string; note: string };
        Returns: string;
      };
      complete_appointment_followup: { Args: { followup: string }; Returns: undefined };
      calendar_action: { Args: { payload: Json }; Returns: undefined };
      manage_admin_block: {
        Args: {
          block_id: string | null;
          action: string;
          local_start: string | null;
          minutes: number | null;
          reason: string;
        };
        Returns: string;
      };
      my_listings: { Args: never; Returns: Json };
      my_enquiries: {
        Args: never;
        Returns: {
          id: string;
          property_ref: string | null;
          title: string | null;
          kind: string;
          status: string;
          message: string | null;
          created_at: string;
        }[];
      };
      seeker_enquiry_history: {
        Args: never;
        Returns: {
          id: string;
          reference: string | null;
          property_ref: string | null;
          title: string | null;
          kind: string;
          status: string;
          message: string | null;
          created_at: string;
        }[];
      };
      customer_kind: { Args: never; Returns: string };
      save_owner_review_details: {
        Args: { review: string; token: string | null; patch: Json; expected_revision: number };
        Returns: number;
      };
      admin_property_document_state: { Args: { property: string }; Returns: Json };
      admin_record_document_verification: {
        Args: { property: string; item: string; answer: string; decision: string };
        Returns: undefined;
      };
      my_current_property_review: { Args: { property: string }; Returns: Json };
      owner_workspace_agenda: { Args: { property?: string }; Returns: Json };
      owner_portfolio_activity: { Args: never; Returns: Json };
      save_owner_availability_bulk: { Args: { targets: Json; schedule: Json }; Returns: undefined };
      save_availability: {
        Args: { pid: string; slots: Json; version: string };
        Returns: undefined;
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      is_admin: { Args: never; Returns: boolean };
      next_ref: { Args: { _prefix: string }; Returns: string };
      submit_seller_application: { Args: { _data: Json }; Returns: string };
      complete_seller_password_change: { Args: Record<PropertyKey, never>; Returns: undefined };
      admin_seller_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          seller_count: number;
          listing_count: number;
          pending_count: number;
          enquiry_count: number;
          interest_count: number;
        }[];
      };
      admin_sellers: {
        Args: Record<PropertyKey, never>;
        Returns: {
          user_id: string;
          email: string;
          full_name: string;
          phone: string;
          alternate_phone: string | null;
          address: string | null;
          must_change_password: boolean;
          created_at: string;
          listing_count: number;
        }[];
      };
      admin_seller_contacts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          auth_user_id: string | null;
          email: string | null;
          full_name: string;
          phone: string | null;
          alternate_phone: string | null;
          address: string | null;
          must_change_password: boolean;
          created_at: string;
          listing_count: number;
        }[];
      };
    };
    Enums: {
      app_role: "admin" | "staff";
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
      app_role: ["admin", "staff"],
    },
  },
} as const;
