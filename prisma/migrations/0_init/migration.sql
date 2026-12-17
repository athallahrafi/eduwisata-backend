-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'EDITOR');

-- CreateEnum
CREATE TYPE "ProductStatus" AS ENUM ('ACTIVE', 'DRAFT');

-- CreateEnum
CREATE TYPE "ArticleStatus" AS ENUM ('PUBLISHED', 'DRAFT');

-- CreateEnum
CREATE TYPE "FileVisibility" AS ENUM ('PUBLIC', 'PRIVATE');

-- CreateEnum
CREATE TYPE "ProductCategoryType" AS ENUM ('anggrek', 'madu_lanceng');

-- CreateEnum
CREATE TYPE "OrchidType" AS ENUM ('spesies', 'hibrida');

-- CreateEnum
CREATE TYPE "FlowerColor" AS ENUM ('putih', 'ungu', 'kuning', 'merah_muda', 'merah', 'oranye', 'hijau', 'multiwarna', 'lainnya');

-- CreateEnum
CREATE TYPE "FlowerPattern" AS ENUM ('polos', 'bintik', 'garis', 'gradasi');

-- CreateEnum
CREATE TYPE "GrowthStage" AS ENUM ('seedling', 'remaja', 'dewasa', 'siap_berbunga');

-- CreateEnum
CREATE TYPE "BloomStatus" AS ENUM ('berbunga', 'kuncup', 'belum_berbunga');

-- CreateEnum
CREATE TYPE "CareDifficulty" AS ENUM ('pemula', 'menengah', 'ahli');

-- CreateEnum
CREATE TYPE "LightRequirement" AS ENUM ('rendah', 'sedang', 'tinggi');

-- CreateEnum
CREATE TYPE "HoneyColor" AS ENUM ('kuning_bening', 'kuning_keemasan', 'cokelat', 'cokelat_tua');

-- CreateEnum
CREATE TYPE "HoneyTaste" AS ENUM ('asam_segar', 'manis_asam', 'manis');

-- CreateEnum
CREATE TYPE "HoneyPackageType" AS ENUM ('botol_kaca', 'botol_plastik', 'sachet');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(191) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'EDITOR',
    "avatar" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_online" BOOLEAN NOT NULL DEFAULT false,
    "last_active_at" TIMESTAMP(3),
    "token_version" INTEGER NOT NULL DEFAULT 0,
    "active_session_ip" VARCHAR(64),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "slug" VARCHAR(140) NOT NULL,
    "category_type" "ProductCategoryType",
    "color" VARCHAR(30) NOT NULL DEFAULT 'success',
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "slug" VARCHAR(200) NOT NULL,
    "category_id" TEXT,
    "price" INTEGER NOT NULL DEFAULT 0,
    "unit" VARCHAR(50) NOT NULL DEFAULT 'paket',
    "stock" INTEGER NOT NULL DEFAULT 0,
    "status" "ProductStatus" NOT NULL DEFAULT 'ACTIVE',
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "images" JSONB,
    "short_description" VARCHAR(300),
    "description" TEXT,
    "storage_location" VARCHAR(160),
    "suitable_for" VARCHAR(160),
    "created_by_id" TEXT,
    "created_by_name" VARCHAR(120),
    "updated_by_id" TEXT,
    "updated_by_name" VARCHAR(120),
    "deleted_by_id" TEXT,
    "deleted_by_name" VARCHAR(120),
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orchid_attributes" (
    "id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "local_name" VARCHAR(120) NOT NULL,
    "scientific_name" VARCHAR(160),
    "orchid_type" "OrchidType" NOT NULL,
    "flower_color" "FlowerColor" NOT NULL,
    "flower_pattern" "FlowerPattern" NOT NULL,
    "growth_stage" "GrowthStage" NOT NULL,
    "bloom_status" "BloomStatus" NOT NULL,
    "pot_size" VARCHAR(60) NOT NULL,
    "care_difficulty" "CareDifficulty" NOT NULL,
    "light_requirement" "LightRequirement" NOT NULL,
    "care_notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orchid_attributes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "honey_attributes" (
    "id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "bee_species" VARCHAR(120) NOT NULL,
    "nectar_source" VARCHAR(120) NOT NULL,
    "color" "HoneyColor" NOT NULL,
    "taste" "HoneyTaste" NOT NULL,
    "package_volume_ml" INTEGER NOT NULL,
    "package_type" "HoneyPackageType" NOT NULL,
    "origin_location" VARCHAR(160) NOT NULL,
    "harvest_date" TIMESTAMP(3),
    "expiry_date" TIMESTAMP(3) NOT NULL,
    "pirt_number" VARCHAR(80),
    "halal_status" BOOLEAN NOT NULL DEFAULT false,
    "usage_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "honey_attributes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "articles" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(220) NOT NULL,
    "slug" VARCHAR(240) NOT NULL,
    "excerpt" VARCHAR(400),
    "content" TEXT NOT NULL,
    "cover_image" TEXT,
    "author_name" VARCHAR(120) NOT NULL DEFAULT 'Admin Eduwisata',
    "author_id" TEXT,
    "created_by_id" TEXT,
    "created_by_name" VARCHAR(120),
    "updated_by_id" TEXT,
    "updated_by_name" VARCHAR(120),
    "deleted_by_id" TEXT,
    "deleted_by_name" VARCHAR(120),
    "deleted_at" TIMESTAMP(3),
    "topic" VARCHAR(80) NOT NULL DEFAULT 'Umum',
    "tags" JSONB,
    "status" "ArticleStatus" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "action" VARCHAR(30) NOT NULL,
    "entity_type" VARCHAR(30) NOT NULL,
    "entity_id" VARCHAR(60),
    "entity_title" VARCHAR(255) NOT NULL,
    "message" VARCHAR(500) NOT NULL,
    "actor_id" TEXT,
    "actor_name" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_reads" (
    "id" TEXT NOT NULL,
    "notification_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "read_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_reads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" TEXT NOT NULL,
    "sender_id" TEXT NOT NULL,
    "recipient_id" TEXT NOT NULL,
    "subject" VARCHAR(200),
    "body" TEXT NOT NULL,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "testimonials" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "author" VARCHAR(120) NOT NULL,
    "content" VARCHAR(500) NOT NULL,
    "cover_image" TEXT,
    "social_url" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "testimonials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_settings" (
    "key" VARCHAR(80) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "file_assets" (
    "id" TEXT NOT NULL,
    "bucket" VARCHAR(80) NOT NULL,
    "key" VARCHAR(255) NOT NULL,
    "mime" VARCHAR(100) NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" VARCHAR(64),
    "visibility" "FileVisibility" NOT NULL DEFAULT 'PUBLIC',
    "entity" VARCHAR(50) NOT NULL,
    "entity_id" VARCHAR(80),
    "owner_id" TEXT,
    "orig_name" VARCHAR(255),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "file_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "categories_name_key" ON "categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "products_slug_key" ON "products"("slug");

-- CreateIndex
CREATE INDEX "products_category_id_idx" ON "products"("category_id");

-- CreateIndex
CREATE INDEX "products_status_idx" ON "products"("status");

-- CreateIndex
CREATE INDEX "products_featured_idx" ON "products"("featured");

-- CreateIndex
CREATE INDEX "products_deleted_at_idx" ON "products"("deleted_at");

-- CreateIndex
CREATE INDEX "products_created_by_id_idx" ON "products"("created_by_id");

-- CreateIndex
CREATE INDEX "products_updated_by_id_idx" ON "products"("updated_by_id");

-- CreateIndex
CREATE INDEX "products_deleted_by_id_idx" ON "products"("deleted_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "orchid_attributes_product_id_key" ON "orchid_attributes"("product_id");

-- CreateIndex
CREATE INDEX "orchid_attributes_flower_color_idx" ON "orchid_attributes"("flower_color");

-- CreateIndex
CREATE INDEX "orchid_attributes_growth_stage_idx" ON "orchid_attributes"("growth_stage");

-- CreateIndex
CREATE INDEX "orchid_attributes_care_difficulty_idx" ON "orchid_attributes"("care_difficulty");

-- CreateIndex
CREATE UNIQUE INDEX "honey_attributes_product_id_key" ON "honey_attributes"("product_id");

-- CreateIndex
CREATE INDEX "honey_attributes_nectar_source_idx" ON "honey_attributes"("nectar_source");

-- CreateIndex
CREATE INDEX "honey_attributes_package_volume_ml_idx" ON "honey_attributes"("package_volume_ml");

-- CreateIndex
CREATE UNIQUE INDEX "articles_slug_key" ON "articles"("slug");

-- CreateIndex
CREATE INDEX "articles_status_idx" ON "articles"("status");

-- CreateIndex
CREATE INDEX "articles_topic_idx" ON "articles"("topic");

-- CreateIndex
CREATE INDEX "articles_published_at_idx" ON "articles"("published_at");

-- CreateIndex
CREATE INDEX "articles_author_id_idx" ON "articles"("author_id");

-- CreateIndex
CREATE INDEX "articles_deleted_at_idx" ON "articles"("deleted_at");

-- CreateIndex
CREATE INDEX "articles_created_by_id_idx" ON "articles"("created_by_id");

-- CreateIndex
CREATE INDEX "articles_updated_by_id_idx" ON "articles"("updated_by_id");

-- CreateIndex
CREATE INDEX "articles_deleted_by_id_idx" ON "articles"("deleted_by_id");

-- CreateIndex
CREATE INDEX "notifications_created_at_idx" ON "notifications"("created_at");

-- CreateIndex
CREATE INDEX "notifications_actor_id_idx" ON "notifications"("actor_id");

-- CreateIndex
CREATE INDEX "notification_reads_user_id_idx" ON "notification_reads"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "notification_reads_notification_id_user_id_key" ON "notification_reads"("notification_id", "user_id");

-- CreateIndex
CREATE INDEX "messages_sender_id_idx" ON "messages"("sender_id");

-- CreateIndex
CREATE INDEX "messages_recipient_id_idx" ON "messages"("recipient_id");

-- CreateIndex
CREATE INDEX "messages_created_at_idx" ON "messages"("created_at");

-- CreateIndex
CREATE INDEX "testimonials_created_at_idx" ON "testimonials"("created_at");

-- CreateIndex
CREATE INDEX "file_assets_entity_entity_id_idx" ON "file_assets"("entity", "entity_id");

-- CreateIndex
CREATE INDEX "file_assets_owner_id_idx" ON "file_assets"("owner_id");

-- CreateIndex
CREATE INDEX "file_assets_deleted_at_idx" ON "file_assets"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "file_assets_bucket_key_key" ON "file_assets"("bucket", "key");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_deleted_by_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orchid_attributes" ADD CONSTRAINT "orchid_attributes_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "honey_attributes" ADD CONSTRAINT "honey_attributes_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_deleted_by_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_reads" ADD CONSTRAINT "notification_reads_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_reads" ADD CONSTRAINT "notification_reads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_assets" ADD CONSTRAINT "file_assets_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Enable Row Level Security on all public tables (safe in both vanilla Postgres and Supabase)
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated';
  END IF;
END $$;
