export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      brand_modules: {
        Row: {
          brand_id: string
          config: Json
          created_at: string
          enabled: boolean
          module: Database["public"]["Enums"]["module_key"]
        }
        Insert: {
          brand_id: string
          config?: Json
          created_at?: string
          enabled?: boolean
          module: Database["public"]["Enums"]["module_key"]
        }
        Update: {
          brand_id?: string
          config?: Json
          created_at?: string
          enabled?: boolean
          module?: Database["public"]["Enums"]["module_key"]
        }
        Relationships: [
          {
            foreignKeyName: "brand_modules_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
        ]
      }
      brands: {
        Row: {
          created_at: string
          id: string
          languages: string[]
          name: string
          niche_prompt: string
          owner_id: string
          voice_prompt: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          languages?: string[]
          name: string
          niche_prompt: string
          owner_id: string
          voice_prompt?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          languages?: string[]
          name?: string
          niche_prompt?: string
          owner_id?: string
          voice_prompt?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "brands_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      coin_ledger: {
        Row: {
          coins: number
          created_at: string
          id: number
          job_id: string | null
          kind: Database["public"]["Enums"]["ledger_kind"]
          note: string | null
          owner_id: string
        }
        Insert: {
          coins: number
          created_at?: string
          id?: number
          job_id?: string | null
          kind: Database["public"]["Enums"]["ledger_kind"]
          note?: string | null
          owner_id: string
        }
        Update: {
          coins?: number
          created_at?: string
          id?: number
          job_id?: string | null
          kind?: Database["public"]["Enums"]["ledger_kind"]
          note?: string | null
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "coin_ledger_job_id_owner_id_fkey"
            columns: ["job_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "coin_ledger_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      drafts: {
        Row: {
          brand_id: string
          channel: string
          content: Json
          created_at: string
          error: string | null
          id: string
          job_id: string | null
          media: Json
          owner_id: string
          published_at: string | null
          published_ref: string | null
          status: Database["public"]["Enums"]["draft_status"]
          topic_id: string
          topic_status_before: string | null
          updated_at: string
        }
        Insert: {
          brand_id: string
          channel: string
          content: Json
          created_at?: string
          error?: string | null
          id?: string
          job_id?: string | null
          media?: Json
          owner_id: string
          published_at?: string | null
          published_ref?: string | null
          status?: Database["public"]["Enums"]["draft_status"]
          topic_id: string
          topic_status_before?: string | null
          updated_at?: string
        }
        Update: {
          brand_id?: string
          channel?: string
          content?: Json
          created_at?: string
          error?: string | null
          id?: string
          job_id?: string | null
          media?: Json
          owner_id?: string
          published_at?: string | null
          published_ref?: string | null
          status?: Database["public"]["Enums"]["draft_status"]
          topic_id?: string
          topic_status_before?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "drafts_brand_id_owner_id_fkey"
            columns: ["brand_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "drafts_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drafts_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "drafts_topic_id_brand_id_fkey"
            columns: ["topic_id", "brand_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id", "brand_id"]
          },
        ]
      }
      jobs: {
        Row: {
          brand_id: string | null
          created_at: string
          error: string | null
          est_coins: number | null
          id: string
          kind: string
          owner_id: string
          ref_id: string | null
          result: Json | null
          status: string
          updated_at: string
        }
        Insert: {
          brand_id?: string | null
          created_at?: string
          error?: string | null
          est_coins?: number | null
          id?: string
          kind: string
          owner_id: string
          ref_id?: string | null
          result?: Json | null
          status?: string
          updated_at?: string
        }
        Update: {
          brand_id?: string | null
          created_at?: string
          error?: string | null
          est_coins?: number | null
          id?: string
          kind?: string
          owner_id?: string
          ref_id?: string | null
          result?: Json | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "jobs_brand_id_owner_id_fkey"
            columns: ["brand_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "jobs_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      scout_schedules: {
        Row: {
          active: boolean
          brand_id: string
          created_at: string
          cron: string
          dedupe: string
          id: string
          run_hour: number | null
          sources: Json
          timezone: string
        }
        Insert: {
          active?: boolean
          brand_id: string
          created_at?: string
          cron: string
          dedupe?: string
          id?: string
          run_hour?: number | null
          sources: Json
          timezone?: string
        }
        Update: {
          active?: boolean
          brand_id?: string
          created_at?: string
          cron?: string
          dedupe?: string
          id?: string
          run_hour?: number | null
          sources?: Json
          timezone?: string
        }
        Relationships: [
          {
            foreignKeyName: "scout_schedules_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: true
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
        ]
      }
      telegram_links: {
        Row: {
          chat_id: number
          linked_at: string
          owner_id: string
        }
        Insert: {
          chat_id: number
          linked_at?: string
          owner_id: string
        }
        Update: {
          chat_id?: number
          linked_at?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "telegram_links_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_embeddings: {
        Row: {
          brand_id: string
          created_at: string
          embedding: string
          model: string
          provider: string
          topic_id: string
        }
        Insert: {
          brand_id: string
          created_at?: string
          embedding: string
          model: string
          provider: string
          topic_id: string
        }
        Update: {
          brand_id?: string
          created_at?: string
          embedding?: string
          model?: string
          provider?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_embeddings_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_embeddings_topic_id_brand_id_fkey"
            columns: ["topic_id", "brand_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id", "brand_id"]
          },
        ]
      }
      topics: {
        Row: {
          angle: string | null
          brand_id: string
          created_at: string
          id: string
          job_id: string | null
          score: number | null
          sources: Json
          status: string
          title: string
        }
        Insert: {
          angle?: string | null
          brand_id: string
          created_at?: string
          id?: string
          job_id?: string | null
          score?: number | null
          sources?: Json
          status?: string
          title: string
        }
        Update: {
          angle?: string | null
          brand_id?: string
          created_at?: string
          id?: string
          job_id?: string | null
          score?: number | null
          sources?: Json
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "topics_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topics_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_events: {
        Row: {
          coins: number
          cost_usd: number
          created_at: string
          id: number
          job_id: string
          model: string
          owner_id: string
          provider: string
          units: Json
        }
        Insert: {
          coins?: number
          cost_usd: number
          created_at?: string
          id?: number
          job_id: string
          model: string
          owner_id: string
          provider: string
          units?: Json
        }
        Update: {
          coins?: number
          cost_usd?: number
          created_at?: string
          id?: number
          job_id?: string
          model?: string
          owner_id?: string
          provider?: string
          units?: Json
        }
        Relationships: [
          {
            foreignKeyName: "usage_events_job_id_owner_id_fkey"
            columns: ["job_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "usage_events_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      coin_balances: {
        Row: {
          balance: number | null
          owner_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "coin_ledger_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      coin_charge: {
        Args: { p_coins: number; p_job: string }
        Returns: boolean
      }
      coin_grant: {
        Args: { p_coins: number; p_note?: string; p_owner: string }
        Returns: number
      }
      coin_hold: {
        Args: { p_coins: number; p_job: string; p_owner: string }
        Returns: number
      }
      coin_release: { Args: { p_job: string }; Returns: boolean }
      create_brand: {
        Args: {
          p_languages: string[]
          p_name: string
          p_niche_prompt: string
          p_voice_prompt: string
        }
        Returns: string
      }
      current_app_role: {
        Args: never
        Returns: Database["public"]["Enums"]["app_role"]
      }
      is_admin: { Args: never; Returns: boolean }
      match_brand_topics: {
        Args: {
          p_brand: string
          p_embedding: string
          p_limit?: number
          p_provider: string
          p_threshold: number
        }
        Returns: {
          similarity: number
          topic_id: string
        }[]
      }
      reject_draft: { Args: { p_draft: string }; Returns: undefined }
      rls_status: {
        Args: never
        Returns: {
          rls_enabled: boolean
          table_name: string
        }[]
      }
    }
    Enums: {
      app_role: "super_admin" | "admin" | "user"
      draft_status:
        | "generating"
        | "pending_review"
        | "approved"
        | "rejected"
        | "published"
        | "failed"
      ledger_kind: "topup" | "hold" | "charge" | "refund" | "release" | "grant"
      module_key:
        | "deep_research"
        | "blog_writer"
        | "ig_post"
        | "image_gen"
        | "video_gen"
        | "threads_post"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      app_role: ["super_admin", "admin", "user"],
      draft_status: [
        "generating",
        "pending_review",
        "approved",
        "rejected",
        "published",
        "failed",
      ],
      ledger_kind: ["topup", "hold", "charge", "refund", "release", "grant"],
      module_key: [
        "deep_research",
        "blog_writer",
        "ig_post",
        "image_gen",
        "video_gen",
        "threads_post",
      ],
    },
  },
} as const

