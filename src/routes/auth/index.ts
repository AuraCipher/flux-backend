import { Router } from 'express';
import signupRouter from './signup.routes.js';
import verificationRouter from './verification.routes.js';
import loginRouter from './login.routes.js';
import forgotPasswordRouter from './forgot-password.routes.js';
import resetPasswordRouter from './reset-password.routes.js';
import profileRouter from './profile.routes.js';

const router = Router();

router.use(signupRouter);
router.use(verificationRouter);
router.use(loginRouter);
router.use(forgotPasswordRouter);
router.use(resetPasswordRouter);
router.use(profileRouter);

export default router;
