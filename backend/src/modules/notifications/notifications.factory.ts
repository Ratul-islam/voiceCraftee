import { prisma } from '../../config/db.js'
import { NotificationsRepository } from './notifications.repository.js'
import { NotificationsService } from './notifications.service.js'

export const createNotificationsService = () => new NotificationsService(new NotificationsRepository(prisma))

/** For the rest of the server, which sends notifications when something happens (an MP3 is ready, minutes run low) */
export const notifications = createNotificationsService()
