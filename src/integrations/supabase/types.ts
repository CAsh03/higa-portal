export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      agency_settings: {
        Row: {
          contact_name: string
          currency: string
          id: boolean
          logo_path: string | null
          name: string
          payment_terms: string
          timezone: string
          updated_at: string
          website: string
        }
        ComputedFields: never
        Insert: {
          contact_name?: string
          currency?: string
          id?: boolean
          logo_path?: string | null
          name?: string
          payment_terms?: string
          timezone?: string
          updated_at?: string
          website?: string
        }
        Update: {
          contact_name?: string
          currency?: string
          id?: boolean
          logo_path?: string | null
          name?: string
          payment_terms?: string
          timezone?: string
          updated_at?: string
          website?: string
        }
        Relationships: []
      }
      brand_logins: {
        Row: {
          client_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          user_id: string
        }
        Update: {
          client_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "brand_logins_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          billing_contact: string
          category: string
          color: string
          contact_name: string
          id: string
          invoice_email: string
          job_title: string
          logo_path: string | null
          markets: string[]
          name: string
          onboarding_completed_at: string | null
          products: string
          shop_name: string
          tiktok_shop: boolean
          website: string
        }
        ComputedFields: never
        Insert: {
          billing_contact?: string
          category?: string
          color?: string
          contact_name?: string
          id?: string
          invoice_email?: string
          job_title?: string
          logo_path?: string | null
          markets?: string[]
          name: string
          onboarding_completed_at?: string | null
          products?: string
          shop_name?: string
          tiktok_shop?: boolean
          website?: string
        }
        Update: {
          billing_contact?: string
          category?: string
          color?: string
          contact_name?: string
          id?: string
          invoice_email?: string
          job_title?: string
          logo_path?: string | null
          markets?: string[]
          name?: string
          onboarding_completed_at?: string | null
          products?: string
          shop_name?: string
          tiktok_shop?: boolean
          website?: string
        }
        Relationships: []
      }
      creator_logins: {
        Row: {
          creator_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          creator_id: string
          user_id: string
        }
        Update: {
          creator_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "creator_logins_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "creators"
            referencedColumns: ["id"]
          },
        ]
      }
      creators: {
        Row: {
          content_types: string[]
          country: string | null
          currency: string
          email: string
          id: string
          instagram: string | null
          languages: string[]
          legal_name: string
          name: string
          niches: string[]
          onboarding_completed_at: string | null
          payout_details: string | null
          payout_method: string | null
          paypal_email: string
          shipping_address: string
          tiktok: string | null
          tiktok_shop: boolean
          whatsapp: string
        }
        ComputedFields: never
        Insert: {
          content_types?: string[]
          country?: string | null
          currency?: string
          email: string
          id?: string
          instagram?: string | null
          languages?: string[]
          legal_name?: string
          name: string
          niches?: string[]
          onboarding_completed_at?: string | null
          payout_details?: string | null
          payout_method?: string | null
          paypal_email?: string
          shipping_address?: string
          tiktok?: string | null
          tiktok_shop?: boolean
          whatsapp?: string
        }
        Update: {
          content_types?: string[]
          country?: string | null
          currency?: string
          email?: string
          id?: string
          instagram?: string | null
          languages?: string[]
          legal_name?: string
          name?: string
          niches?: string[]
          onboarding_completed_at?: string | null
          payout_details?: string | null
          payout_method?: string | null
          paypal_email?: string
          shipping_address?: string
          tiktok?: string | null
          tiktok_shop?: boolean
          whatsapp?: string
        }
        Relationships: []
      }
      deal_allocations: {
        Row: {
          amount: number
          client_id: string
          deal_id: string
          id: string
          video_count: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          client_id: string
          deal_id: string
          id?: string
          video_count: number
        }
        Update: {
          amount?: number
          client_id?: string
          deal_id?: string
          id?: string
          video_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "deal_allocations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_allocations_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_allocations_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "payout_queue"
            referencedColumns: ["deal_id"]
          },
        ]
      }
      deal_bonus_tiers: {
        Row: {
          amount: number
          deal_id: string
          id: string
          min_views: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          deal_id: string
          id?: string
          min_views: number
        }
        Update: {
          amount?: number
          deal_id?: string
          id?: string
          min_views?: number
        }
        Relationships: [
          {
            foreignKeyName: "deal_bonus_tiers_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_bonus_tiers_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "payout_queue"
            referencedColumns: ["deal_id"]
          },
        ]
      }
      deals: {
        Row: {
          creator_id: string
          currency: string
          id: string
          is_lost: boolean
          payment_plan: string
          stage: string
          total_amount: number
        }
        ComputedFields: never
        Insert: {
          creator_id: string
          currency?: string
          id?: string
          is_lost?: boolean
          payment_plan?: string
          stage?: string
          total_amount?: number
        }
        Update: {
          creator_id?: string
          currency?: string
          id?: string
          is_lost?: boolean
          payment_plan?: string
          stage?: string
          total_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "deals_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "creators"
            referencedColumns: ["id"]
          },
        ]
      }
      deliverables: {
        Row: {
          client_id: string
          comments: number
          cost: number
          deal_id: string
          draft_url: string | null
          id: string
          likes: number
          live_at: string | null
          live_url: string | null
          platform: string
          saves: number
          shares: number
          stage: string
          views: number
        }
        ComputedFields: never
        Insert: {
          client_id: string
          comments?: number
          cost?: number
          deal_id: string
          draft_url?: string | null
          id?: string
          likes?: number
          live_at?: string | null
          live_url?: string | null
          platform?: string
          saves?: number
          shares?: number
          stage?: string
          views?: number
        }
        Update: {
          client_id?: string
          comments?: number
          cost?: number
          deal_id?: string
          draft_url?: string | null
          id?: string
          likes?: number
          live_at?: string | null
          live_url?: string | null
          platform?: string
          saves?: number
          shares?: number
          stage?: string
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "deliverables_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deliverables_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deliverables_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "payout_queue"
            referencedColumns: ["deal_id"]
          },
        ]
      }
      documents: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          body: string
          created_at: string
          creator_id: string
          file_path: string | null
          file_sha256: string | null
          fingerprint: string | null
          id: string
          kind: string
          paypal_id: string | null
          sent_at: string | null
          title: string
          typed_name: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          body?: string
          created_at?: string
          creator_id: string
          file_path?: string | null
          file_sha256?: string | null
          fingerprint?: string | null
          id?: string
          kind: string
          paypal_id?: string | null
          sent_at?: string | null
          title: string
          typed_name?: string | null
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          body?: string
          created_at?: string
          creator_id?: string
          file_path?: string | null
          file_sha256?: string | null
          fingerprint?: string | null
          id?: string
          kind?: string
          paypal_id?: string | null
          sent_at?: string | null
          title?: string
          typed_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "creators"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_requests: {
        Row: {
          created_at: string
          details: NonNullable<Json>
          email: string
          id: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          role: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: NonNullable<Json>
          email: string
          id?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          role: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          details?: NonNullable<Json>
          email?: string
          id?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          role?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          deal_id: string
          id: string
          kind: string
          label: string
          method: string | null
          paid_on: string | null
          status: string
          transaction_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          deal_id: string
          id?: string
          kind: string
          label?: string
          method?: string | null
          paid_on?: string | null
          status?: string
          transaction_id?: string | null
        }
        Update: {
          amount?: number
          deal_id?: string
          id?: string
          kind?: string
          label?: string
          method?: string | null
          paid_on?: string | null
          status?: string
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "payout_queue"
            referencedColumns: ["deal_id"]
          },
        ]
      }
      portal_activity: {
        Row: {
          actor_id: string
          created_at: string
          id: string
          kind: string
          target_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          id?: string
          kind: string
          target_id?: string | null
          user_id?: string | null
        }
        Update: {
          actor_id?: string
          created_at?: string
          id?: string
          kind?: string
          target_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      portal_invites: {
        Row: {
          accepted_at: string | null
          cancelled_at: string | null
          client_id: string | null
          creator_id: string | null
          email: string
          expires_at: string
          id: string
          kind: string
          team_role: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          cancelled_at?: string | null
          client_id?: string | null
          creator_id?: string | null
          email: string
          expires_at?: string
          id?: string
          kind: string
          team_role?: string | null
          token?: string
        }
        Update: {
          accepted_at?: string | null
          cancelled_at?: string | null
          client_id?: string | null
          creator_id?: string | null
          email?: string
          expires_at?: string
          id?: string
          kind?: string
          team_role?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_invites_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_invites_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "creators"
            referencedColumns: ["id"]
          },
        ]
      }
      submissions: {
        Row: {
          created_at: string
          creator_id: string
          deliverable_id: string
          file_path: string | null
          id: string
          kind: string
          note: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          creator_id: string
          deliverable_id: string
          file_path?: string | null
          id?: string
          kind: string
          note?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          url?: string | null
        }
        Update: {
          created_at?: string
          creator_id?: string
          deliverable_id?: string
          file_path?: string | null
          id?: string
          kind?: string
          note?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "submissions_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "creators"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "submissions_deliverable_id_fkey"
            columns: ["deliverable_id"]
            isOneToOne: false
            referencedRelation: "deliverables"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          role: string
          user_id: string
        }
        Update: {
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      ugc_creators: {
        Row: {
          client_id: string
          cost_per_video: number
          deal_amount: number
          id: string
          name: string
          status: string
          videos: number
        }
        ComputedFields: never
        Insert: {
          client_id: string
          cost_per_video?: number
          deal_amount?: number
          id?: string
          name: string
          status?: string
          videos?: number
        }
        Update: {
          client_id?: string
          cost_per_video?: number
          deal_amount?: number
          id?: string
          name?: string
          status?: string
          videos?: number
        }
        Relationships: [
          {
            foreignKeyName: "ugc_creators_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      ugc_posts: {
        Row: {
          client_id: string
          id: string
          posted_on: string | null
          ugc_id: string
          url: string | null
          views: number
        }
        ComputedFields: never
        Insert: {
          client_id: string
          id?: string
          posted_on?: string | null
          ugc_id: string
          url?: string | null
          views?: number
        }
        Update: {
          client_id?: string
          id?: string
          posted_on?: string | null
          ugc_id?: string
          url?: string | null
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "ugc_posts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ugc_posts_ugc_id_fkey"
            columns: ["ugc_id"]
            isOneToOne: false
            referencedRelation: "ugc_creators"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      payout_queue: {
        Row: {
          bonus_due: number | null
          creator: string | null
          creator_id: string | null
          currency: string | null
          deal_id: string | null
          email: string | null
          installment_due: number | null
          paid: number | null
          payout_details: string | null
          payout_method: string | null
          total_amount: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "deals_creator_id_fkey"
            columns: ["creator_id"]
            isOneToOne: false
            referencedRelation: "creators"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_portal_invite: { Args: { p_token: string }; Returns: string }
      brand_dashboard: { Args: { p_client_id?: string }; Returns: Json }
      can_read_document_file: { Args: { p_path: string }; Returns: boolean }
      cancel_portal_invite: { Args: { p_invite: string }; Returns: undefined }
      create_brand_team_invite: {
        Args: { p_client_id: string; p_email: string }
        Returns: string
      }
      create_portal_invite: {
        Args: { p_email: string; p_entity_id: string; p_kind: string }
        Returns: string
      }
      create_team_invite: {
        Args: { p_email: string; p_role: string }
        Returns: string
      }
      creator_accept_contract: {
        Args: {
          p_acknowledged: boolean
          p_doc: string
          p_paypal_id: string
          p_typed_name: string
        }
        Returns: string
      }
      creator_documents: { Args: Record<PropertyKey, never>; Returns: Json }
      creator_portal: { Args: Record<PropertyKey, never>; Returns: Json }
      creator_public_profile: { Args: { p_creator: string }; Returns: Json }
      creator_submit: {
        Args: {
          p_deliverable_id: string
          p_file_path?: string
          p_kind: string
          p_note?: string
          p_url?: string
        }
        Returns: string
      }
      is_team: { Args: { write_access?: boolean }; Returns: boolean }
      manages_team: { Args: Record<PropertyKey, never>; Returns: boolean }
      mark_deal_paid: {
        Args: { p_deal_id: string; p_transaction_id?: string }
        Returns: undefined
      }
      onboarding_queue: { Args: Record<PropertyKey, never>; Returns: Json }
      onboarding_state: { Args: Record<PropertyKey, never>; Returns: Json }
      own_brand_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      own_creator_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      portal_logins: { Args: { p_workspace: string }; Returns: Json }
      portal_roles: { Args: Record<PropertyKey, never>; Returns: Json }
      review_onboarding_request:
        | {
            Args: { p_approve: boolean; p_note?: string; p_request: string }
            Returns: undefined
          }
        | {
            Args: {
              p_approve: boolean
              p_note: string
              p_request: string
              p_target: string
            }
            Returns: undefined
          }
      review_queue: { Args: Record<PropertyKey, never>; Returns: Json }
      review_submission: {
        Args: { p_approve: boolean; p_id: string; p_note?: string }
        Returns: undefined
      }
      revoke_portal_login: {
        Args: { p_kind: string; p_target: string; p_user: string }
        Returns: undefined
      }
      save_deal: {
        Args: {
          p_allocations: Json
          p_creator_id: string
          p_currency: string
          p_id: string | null
          p_is_lost: boolean
          p_payment_plan: string
          p_stage: string
          p_tiers: Json
          p_total_amount: number
        }
        Returns: string
      }
      submit_onboarding: {
        Args: { p_details: Json; p_role: string }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
