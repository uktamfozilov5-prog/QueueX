import { Router } from 'express';
import { createScheduleController } from '../controllers/scheduleController.js';
import { requireAdmin, requireClient, verifyToken } from '../middleware/authMiddleware.js';

export function createScheduleRouter(db) {
  const router = Router();
  const controller = createScheduleController(db);

  router.get('/staff', verifyToken, controller.listStaff);
  router.get('/calendar', verifyToken, controller.getCalendar);
  router.get('/holidays', verifyToken, controller.listHolidays);
  router.get('/bookings/availability', verifyToken, controller.getBookingAvailability);
  router.get('/bookings', verifyToken, controller.listBookings);
  router.get('/staff/:staffId/schedule', verifyToken, controller.getSchedule);

  router.post('/bookings', verifyToken, requireClient, controller.createBooking);
  router.delete('/bookings/:id', verifyToken, controller.cancelBooking);
  router.post('/holidays', verifyToken, requireAdmin, controller.addHoliday);
  router.delete('/holidays/:id', verifyToken, requireAdmin, controller.deleteHoliday);
  router.post('/staff/:staffId/working-hours', verifyToken, requireAdmin, controller.addWorkingHours);
  router.delete('/working-hours/:id', verifyToken, requireAdmin, controller.deleteWorkingHours);
  router.post('/staff/:staffId/days-off', verifyToken, requireAdmin, controller.addDayOff);
  router.delete('/days-off/:id', verifyToken, requireAdmin, controller.deleteDayOff);

  return router;
}
