import { Router } from 'express';
import signupRouter from './signup.routes.js';
import verificationRouter from './verification.routes.js';

const router = Router();

router.use(signupRouter);
router.use(verificationRouter);

export default router;
