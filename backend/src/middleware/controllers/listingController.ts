import { Request, Response } from 'express'
import multer from 'multer'
import * as listingService from '../../services/listingService'
import * as cloudinary from '../../utils/cloudinary'
import { asyncHandler } from '../../utils/asyncHandler'
import { isPaged, type PageParams } from '../../utils/pagination'

// ── POST /listings ────────────────────────────────────────────────────────────

export const createListing = asyncHandler(async (req: Request, res: Response) => {
  const ownerId = (req as any).userId
  const { title, description, category, dailyPrice, itemValue, depositAmount, latitude, longitude, city, address, pickupOnCampus, meetsOnCampus, campusSite } = req.body

  const listing = await listingService.createListing(ownerId, {
    title,
    description,
    category,
    dailyPrice: Number(dailyPrice),
    itemValue: itemValue != null ? Number(itemValue) : undefined,
    depositAmount: depositAmount != null ? Number(depositAmount) : undefined,
    latitude: latitude != null ? Number(latitude) : undefined,
    longitude: longitude != null ? Number(longitude) : undefined,
    city,
    address,
    pickupOnCampus,
    meetsOnCampus,
    campusSite,
  })
  return res.status(201).json(listing)
})


// ── GET /listings ─────────────────────────────────────────────────────────────

export const browseListings = asyncHandler(async (req: Request, res: Response) => {
  // req.query has already been coerced and validated by BrowseListingsQuerySchema
  const {
    q: query,
    category,
    city,
    minPrice,
    maxPrice,
    latitude,
    longitude,
    radiusKm,
    limit,
    offset,
    cursor,
    includeUnavailable,
    campusPickup,
    campusSite,
  } = req.query as any
  // "Campus pickup" means the viewer's own campus when they have one.
  const campus = campusPickup ? await listingService.viewerCampus((req as any).userId) : null

  // Cursor pages for current builds (limit without offset, or a cursor);
  // offset pages with a total for builds from before them.
  if (cursor !== undefined || (limit !== undefined && offset === undefined)) {
    const page = await listingService.browseListingsPage(
      { query, category, city, minPrice, maxPrice, latitude, longitude, radiusKm, includeUnavailable, campusPickup, campus, campusSite, viewerId: (req as any).userId },
      { limit, cursor }
    )
    return res.json(page)
  }

  const result = await listingService.browseListings({
    query,
    category,
    city,
    minPrice,
    maxPrice,
    latitude,
    longitude,
    radiusKm,
    limit,
    offset,
    includeUnavailable,
    campusPickup,
    campus,
    campusSite,
    viewerId: (req as any).userId,
  })
  return res.json(result)
})


// ── GET /listings/categories ──────────────────────────────────────────────────

export const getListingCategories = asyncHandler(async (req: Request, res: Response) => {
  const categories = await listingService.getListingCategories((req as any).userId)
  return res.json({ categories })
})

// ── GET /listings/:id ─────────────────────────────────────────────────────────

export const getListing = asyncHandler(async (req: Request, res: Response) => {
  const id = req.params.id as string
  const listing = await listingService.getListingById(id, (req as any).userId)
  return res.json(listing)
})

// ── GET /listings/me ──────────────────────────────────────────────────────────

export const getMyListings = asyncHandler(async (req: Request, res: Response) => {
  const ownerId = (req as any).userId
  const params = req.query as PageParams
  if (isPaged(params)) return res.json(await listingService.listMyListingsPage(ownerId, params))
  const listings = await listingService.getMyListings(ownerId)
  return res.json(listings)
})

// ── PATCH /listings/:id ───────────────────────────────────────────────────────

export const updateListing = asyncHandler(async (req: Request, res: Response) => {
  const ownerId = (req as any).userId as string
  const id = req.params.id as string
  const { title, description, category, dailyPrice, itemValue, depositAmount, latitude, longitude, city, address, pickupOnCampus, meetsOnCampus, campusSite } = req.body

  const listing = await listingService.updateListing(id, ownerId, {
    title,
    description,
    category,
    dailyPrice: dailyPrice != null ? Number(dailyPrice) : undefined,
    itemValue: itemValue != null ? Number(itemValue) : undefined,
    depositAmount: depositAmount != null ? Number(depositAmount) : undefined,
    latitude: latitude != null ? Number(latitude) : undefined,
    longitude: longitude != null ? Number(longitude) : undefined,
    city,
    address,
    pickupOnCampus,
    meetsOnCampus,
    campusSite,
  })
  return res.json(listing)
})

// ── PATCH /listings/:id/availability ─────────────────────────────────────────

export const toggleAvailability = asyncHandler(async (req: Request, res: Response) => {
  const ownerId = (req as any).userId as string
  const id = req.params.id as string
  const { isAvailable } = req.body

  const result = await listingService.setAvailability(id, ownerId, isAvailable)
  return res.json(result)
})


// ── DELETE /listings/:id ──────────────────────────────────────────────────────

export const deleteListing = asyncHandler(async (req: Request, res: Response) => {
  const ownerId = (req as any).userId as string
  const id = req.params.id as string
  const photoUrls = await listingService.deleteListing(id, ownerId)
  await cloudinary.deleteOwnImages(photoUrls)
  return res.status(204).send()
})

// ── POST /listings/:id/images ─────────────────────────────────────────────────

export const uploadListingImage = asyncHandler(async (req: Request, res: Response) => {
  const ownerId = (req as any).userId as string
  const id = req.params.id as string

  if (!req.file) {
    return res.status(400).json({ error: 'No image file provided.' })
  }

  // Ownership and the photo cap are checked before anything reaches Cloudinary.
  await listingService.assertCanAddListingImage(id, ownerId)

  // Let Cloudinary auto-generate the public_id to avoid folder permission issues
  const url = await cloudinary.uploadImage(req.file.buffer, 'listings')
  const image = await listingService.addListingImage(id, ownerId, url)
  return res.status(201).json(image)
})

// ── DELETE /listings/:id/images/:imageId ──────────────────────────────────────

export const deleteListingImage = asyncHandler(async (req: Request, res: Response) => {
  const ownerId = (req as any).userId as string
  const id = req.params.id as string
  const imageId = req.params.imageId as string

  const url = await listingService.deleteListingImage(id, imageId, ownerId)
  await cloudinary.deleteOwnImages([url])

  return res.status(204).send()
})
