import { z } from 'zod';

import { newPasswordSchema } from './password.validator.js';
import { usernameField, displayNameField } from './profile-fields.js';

// Signup shares the profile-field rules defined in profile-fields.ts
// (mirrored by mobile lib/shared/profile_validation.dart). Editing a rule
// there updates signup and profile update together — do not inline new
// limits here.
export const signupSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Invalid email address')
    .max(255, 'Email must be under 255 characters')
    .transform((e) => e.toLowerCase()),
  username: usernameField,
  password: newPasswordSchema(),
  displayName: displayNameField.optional(),
});

export type SignupInput = z.infer<typeof signupSchema>;
