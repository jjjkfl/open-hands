import express from 'express';
import { z } from 'zod';
import { getAllSettings, saveSettings, writeAudit, DEFAULT_SETTINGS } from '../db.js';
import { asyncHandler, validate, requireRole, ROLES, ipOf } from '../lib/util.js';

const router = express.Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await getAllSettings());
  })
);

const companySchema = z.object({
  name: z.string().trim().min(2).max(100),
  legalName: z.string().trim().max(150).optional().nullable(),
  tagline: z.string().trim().max(200).optional().nullable(),
  email: z.string().trim().email('Enter a valid email'),
  phone: z.string().trim().max(30).optional().nullable(),
  website: z.string().trim().max(120).optional().nullable(),
  addressLine1: z.string().trim().max(200).optional().nullable(),
  city: z.string().trim().max(60).optional().nullable(),
  state: z.string().trim().max(60).optional().nullable(),
  pincode: z.string().trim().max(10).optional().nullable(),
  country: z.string().trim().max(60).optional().nullable(),
  gstin: z.string().trim().max(20).optional().nullable(),
  cin: z.string().trim().max(30).optional().nullable(),
  timezone: z.string().trim().max(60).optional(),
  currency: z.string().trim().max(6).optional(),
  logoMark: z.string().trim().max(4).optional(),
});

const attendanceSchema = z.object({
  autoAbsent: z.boolean().optional(),
  allowSelfCorrection: z.boolean().optional(),
  correctionWindowDays: z.coerce.number().int().min(1).max(60).optional(),
  overtimeEnabled: z.boolean().optional(),
  overtimeAfterMinutes: z.coerce.number().int().min(0).max(120).optional(),
  halfDayFraction: z.coerce.number().min(0.1).max(0.9).optional(),
  requireApprovalForCorrection: z.boolean().optional(),
});

const leaveSchema = z.object({
  approvalLevels: z.coerce.number().int().min(1).max(2).optional(),
  allowHalfDay: z.boolean().optional(),
  maxBackdatedDays: z.coerce.number().int().min(0).max(30).optional(),
  allowNegativeBalance: z.boolean().optional(),
  maxConsecutiveDays: z.coerce.number().int().min(1).max(90).optional(),
});

const generalSchema = z.object({
  weekStartsOn: z.coerce.number().int().min(0).max(6).optional(),
  fiscalYearStartMonth: z.coerce.number().int().min(1).max(12).optional(),
  dateFormat: z.string().max(20).optional(),
  probationMonths: z.coerce.number().int().min(0).max(24).optional(),
  annualLeaveRefreshMonth: z.coerce.number().int().min(1).max(12).optional(),
});

router.patch(
  '/',
  requireRole(ROLES.SUPER_ADMIN),
  asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const current = await getAllSettings();
    const updates = {};
    if (body.company) {
      updates.company = { ...current.company, ...validate(companySchema.partial(), body.company) };
    }
    if (body.attendance) updates.attendance = { ...current.attendance, ...validate(attendanceSchema, body.attendance) };
    if (body.leave) updates.leave = { ...current.leave, ...validate(leaveSchema, body.leave) };
    if (body.general) updates.general = { ...current.general, ...validate(generalSchema, body.general) };
    if (!Object.keys(updates).length) throw new Error('No settings provided');
    for (const [key, value] of Object.entries(updates)) await saveSettings(key, value);
    await writeAudit({ actor: req.user, action: 'settings_updated', entity: 'settings', summary: `Updated ${Object.keys(updates).join(', ')} settings`, meta: updates, ip: ipOf(req) });
    res.json(await getAllSettings());
  })
);

router.post(
  '/reset',
  requireRole(ROLES.SUPER_ADMIN),
  asyncHandler(async (req, res) => {
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) await saveSettings(key, value);
    await writeAudit({ actor: req.user, action: 'settings_reset', entity: 'settings', summary: 'Reset company settings to defaults', ip: ipOf(req) });
    res.json(await getAllSettings());
  })
);

export default router;
