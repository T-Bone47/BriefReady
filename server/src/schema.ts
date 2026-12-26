import { z } from 'zod';
import { categories } from './audit.js';

export const AnalyzeInputSchema = z.object({
  requestText: z
    .string()
    .trim()
    .min(10, 'Enter at least 10 characters.')
    .max(3000, 'Limit the request to 3,000 characters.'),
});

export const CompareInputSchema = z.object({
  originalText: z
    .string()
    .trim()
    .min(10, 'Original request must be at least 10 characters.')
    .max(3000, 'Limit the original request to 3,000 characters.'),
  revisedText: z
    .string()
    .trim()
    .min(10, 'Revised request must be at least 10 characters.')
    .max(3000, 'Limit the revised request to 3,000 characters.'),
});

export const ExtractionSchema = z.object({
  requirements: z
    .array(
      z.object({
        category: z.enum(categories),
        status: z.enum(['confirmed', 'unclear', 'missing', 'excluded']),
        sourceQuote: z.string().max(3000),
        reason: z.string().trim().min(1).max(500),
      }),
    )
    .min(1)
    .max(40),
});
