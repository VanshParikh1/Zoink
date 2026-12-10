-- Campus pickup options on listings. Additive with safe defaults: every
-- existing listing stays an own-area pickup with no campus option.
ALTER TABLE "listings"
  ADD COLUMN "pickupOnCampus" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "meetsOnCampus" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "campus" "University",
  ADD COLUMN "campusSite" TEXT;
