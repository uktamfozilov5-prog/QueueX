import { Router } from 'express';
import { createAuthController } from '../controllers/authController.js';
import { verifyToken } from '../middleware/authMiddleware.js';

export function createAuthRouter(db) {
  const router = Router();
  const controller = createAuthController(db);

  router.post('/register', controller.register);
  router.post('/login', controller.login);
  router.post('/admin-login', controller.adminLogin);
  router.get('/me', verifyToken, controller.me);

  return router;
}
