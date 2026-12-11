-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('client', 'establishment');

-- CreateEnum
CREATE TYPE "booking_status" AS ENUM ('pending', 'confirmed', 'declined', 'cancelled', 'completed');

-- CreateEnum
CREATE TYPE "inquiry_status" AS ENUM ('open', 'closed');

-- CreateTable
CREATE TABLE "users" (
    "user_id" SERIAL NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "role" "user_role" NOT NULL DEFAULT 'client',
    "profile_photo" VARCHAR(500),
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "categories" (
    "category_id" SERIAL NOT NULL,
    "category_name" VARCHAR(100) NOT NULL,
    "description" TEXT,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("category_id")
);

-- CreateTable
CREATE TABLE "establishments" (
    "establishment_id" SERIAL NOT NULL,
    "category_id" INTEGER NOT NULL,
    "owner_user_id" INTEGER NOT NULL,
    "establishment_name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "address" VARCHAR(255) NOT NULL,
    "contact_number" VARCHAR(30),
    "opening_hours" VARCHAR(255),
    "cover_photo" VARCHAR(500),
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "establishments_pkey" PRIMARY KEY ("establishment_id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "review_id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "establishment_id" INTEGER NOT NULL,
    "rating" INTEGER NOT NULL,
    "review_title" VARCHAR(150) NOT NULL,
    "review_text" TEXT NOT NULL,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("review_id")
);

-- CreateTable
CREATE TABLE "review_photos" (
    "photo_id" SERIAL NOT NULL,
    "review_id" INTEGER NOT NULL,
    "photo_url" VARCHAR(500) NOT NULL,
    "uploaded_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_photos_pkey" PRIMARY KEY ("photo_id")
);

-- CreateTable
CREATE TABLE "saved_places" (
    "saved_place_id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "establishment_id" INTEGER NOT NULL,
    "saved_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "visited_at" TIMESTAMP(6),

    CONSTRAINT "saved_places_pkey" PRIMARY KEY ("saved_place_id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "booking_id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "establishment_id" INTEGER NOT NULL,
    "booking_date" DATE NOT NULL,
    "booking_time" TIME(0),
    "end_date" DATE,
    "party_size" INTEGER NOT NULL,
    "special_request" VARCHAR(500),
    "status" "booking_status" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("booking_id")
);

-- CreateTable
CREATE TABLE "inquiries" (
    "inquiry_id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "establishment_id" INTEGER NOT NULL,
    "subject" VARCHAR(150) NOT NULL,
    "status" "inquiry_status" NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inquiries_pkey" PRIMARY KEY ("inquiry_id")
);

-- CreateTable
CREATE TABLE "inquiry_messages" (
    "message_id" SERIAL NOT NULL,
    "inquiry_id" INTEGER NOT NULL,
    "sender_id" INTEGER NOT NULL,
    "message_text" TEXT NOT NULL,
    "read_at" TIMESTAMP(6),
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inquiry_messages_pkey" PRIMARY KEY ("message_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "idx_establishments_category" ON "establishments"("category_id");

-- CreateIndex
CREATE INDEX "idx_establishments_owner" ON "establishments"("owner_user_id");

-- CreateIndex
CREATE INDEX "idx_reviews_establishment" ON "reviews"("establishment_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "reviews_user_id_establishment_id_key" ON "reviews"("user_id", "establishment_id");

-- CreateIndex
CREATE INDEX "idx_review_photos_review" ON "review_photos"("review_id");

-- CreateIndex
CREATE UNIQUE INDEX "saved_places_user_id_establishment_id_key" ON "saved_places"("user_id", "establishment_id");

-- CreateIndex
CREATE INDEX "idx_bookings_user" ON "bookings"("user_id", "booking_date" DESC);

-- CreateIndex
CREATE INDEX "idx_bookings_establishment" ON "bookings"("establishment_id", "booking_date");

-- CreateIndex
CREATE INDEX "idx_inquiries_user" ON "inquiries"("user_id");

-- CreateIndex
CREATE INDEX "idx_inquiries_establishment" ON "inquiries"("establishment_id");

-- CreateIndex
CREATE INDEX "idx_inquiry_messages_inquiry" ON "inquiry_messages"("inquiry_id", "message_id");

-- CreateIndex
CREATE INDEX "idx_inquiry_messages_sender" ON "inquiry_messages"("sender_id");

-- AddForeignKey
ALTER TABLE "establishments" ADD CONSTRAINT "establishments_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("category_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "establishments" ADD CONSTRAINT "establishments_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("user_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("establishment_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "review_photos" ADD CONSTRAINT "review_photos_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "reviews"("review_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "saved_places" ADD CONSTRAINT "saved_places_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "saved_places" ADD CONSTRAINT "saved_places_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("establishment_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("establishment_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "inquiries" ADD CONSTRAINT "inquiries_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("establishment_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "inquiry_messages" ADD CONSTRAINT "inquiry_messages_inquiry_id_fkey" FOREIGN KEY ("inquiry_id") REFERENCES "inquiries"("inquiry_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "inquiry_messages" ADD CONSTRAINT "inquiry_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- CHECK constraints (Prisma cannot express these)
ALTER TABLE "reviews"  ADD CONSTRAINT "reviews_rating_check"      CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_party_size_check" CHECK ("party_size" BETWEEN 1 AND 50);
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_end_date_check"   CHECK ("end_date" IS NULL OR "end_date" >= "booking_date");

-- Close the Supabase Data API path. Tables are owned by the
-- connecting role, which bypasses RLS, so NestJS is unaffected.
ALTER TABLE "users"            ENABLE ROW LEVEL SECURITY;
ALTER TABLE "categories"       ENABLE ROW LEVEL SECURITY;
ALTER TABLE "establishments"   ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reviews"          ENABLE ROW LEVEL SECURITY;
ALTER TABLE "review_photos"    ENABLE ROW LEVEL SECURITY;
ALTER TABLE "saved_places"     ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bookings"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inquiries"        ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inquiry_messages" ENABLE ROW LEVEL SECURITY;
