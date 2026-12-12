import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

export interface Staff { id: string; name: string; role: string; color: string }
export interface Shift { id: string; staffId: string; weekday: number; startTime: string; endTime: string }
export interface DayOff { id: string; staffId: string; date: string }
export interface Store { staff: Staff[]; shifts: Shift[]; daysOff: DayOff[] }
interface User { id: string; name: string; email: string; passwordHash: string; role: 'admin' | 'visitor' }
const scrypt = promisify(scryptCallback);

@Injectable()
export class AppService implements OnModuleInit {
  private store: Store = { staff: [], shifts: [], daysOff: [] };
  private users: User[] = [];
  private sessions = new Map<string, { userId: string; expires: number }>();
  private readonly file = process.env.DATA_FILE ?? join(process.cwd(), 'data', 'schedule.json');
  async onModuleInit() {
    try {
      const saved = JSON.parse(await readFile(this.file, 'utf8')) as Store & { users?: User[] };
      this.store = saved;
      this.users = saved.users ?? [];
      this.store.staff = this.store.staff.filter(person => !/Оʼктам Фозилов|О'ктам Фозилов|Октам Фозилов|O'?ktam Fozilov/i.test(person.name));
      this.store.shifts = this.store.shifts.filter(shift => this.store.staff.some(person => person.id === shift.staffId));
      this.store.daysOff = this.store.daysOff.filter(day => this.store.staff.some(person => person.id === day.staffId));
      await this.persist();
    }
    catch {
      this.store = { staff: [
        { id: 's1', name: 'Анна Смирнова', role: 'Старший мастер', color: '#c97659' },
        { id: 's2', name: 'Мадина Каримова', role: 'Бровист', color: '#8c9875' },
        { id: 's3', name: 'Азиза Турсунова', role: 'Мастер маникюра', color: '#8c78a2' },
        { id: 's4', name: 'Сардор Рахимов', role: 'Стилист', color: '#628595' },
      ], shifts: [], daysOff: [] };
      const defaults = [['09:00','18:00'],['10:00','19:00'],['09:00','17:00'],['11:00','20:00']];
      this.store.staff.forEach((person, i) => [1,2,3,4,5,6].forEach(day => this.store.shifts.push({ id: `${person.id}-${day}`, staffId: person.id, weekday: day, startTime: defaults[i][0], endTime: defaults[i][1] })));
      await this.persist();
    }
  }
  private async persist() { await mkdir(dirname(this.file), { recursive: true }); await writeFile(this.file, JSON.stringify({ ...this.store, users: this.users }, null, 2), 'utf8'); }
  private async passwordHash(password: string, salt: string) { return (await scrypt(password, salt, 64) as Buffer).toString('hex'); }
  async register(input: { name: string; email: string; password: string; role: 'admin' | 'visitor'; adminCode?: string }) {
    const name = input.name?.trim(); const email = input.email?.trim().toLowerCase(); const password = input.password;
    if (!name || name.length > 60 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? '') || typeof password !== 'string' || password.length < 8 || password.length > 128) throw new BadRequestException('Укажите имя, корректную почту и пароль от 8 символов');
    if (input.role !== 'admin' && input.role !== 'visitor') throw new BadRequestException('Выберите тип аккаунта');
    if (this.users.some(user => user.email === email)) throw new ConflictException('Аккаунт с такой почтой уже существует');
    if (input.role === 'admin' && (!process.env.ADMIN_REGISTRATION_CODE || !input.adminCode || !timingSafeEqual(Buffer.from(createHash('sha256').update(input.adminCode).digest('hex')), Buffer.from(createHash('sha256').update(process.env.ADMIN_REGISTRATION_CODE).digest('hex'))))) throw new ForbiddenException('Неверный код регистрации администратора');
    if (input.role === 'admin' && this.users.some(user => user.role === 'admin')) throw new ForbiddenException('Администратор уже зарегистрирован');
    const salt = randomBytes(16).toString('hex'); const user: User = { id: randomBytes(16).toString('hex'), name, email, passwordHash: `${salt}:${await this.passwordHash(password, salt)}`, role: input.role };
    this.users.push(user); await this.persist(); return { user: { id: user.id, name, email, role: user.role }, token: this.createSession(user.id) };
  }
  async login(input: { email: string; password: string }) {
    const user = this.users.find(item => item.email === input.email?.trim().toLowerCase());
    if (!user || typeof input.password !== 'string') throw new UnauthorizedException('Неверная почта или пароль');
    const [salt, expected] = user.passwordHash.split(':'); const actual = await this.passwordHash(input.password, salt);
    if (!timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'))) throw new UnauthorizedException('Неверная почта или пароль');
    return { user: { id: user.id, name: user.name, email: user.email, role: user.role }, token: this.createSession(user.id) };
  }
  private createSession(userId: string) { const token = randomBytes(32).toString('hex'); this.sessions.set(token, { userId, expires: Date.now() + 7 * 86400000 }); return token; }
  authenticate(token?: string) { const session = token ? this.sessions.get(token) : undefined; if (!session || session.expires < Date.now()) throw new UnauthorizedException('Войдите в аккаунт'); const user = this.users.find(item => item.id === session.userId); if (!user) throw new UnauthorizedException('Войдите в аккаунт'); return { id: user.id, name: user.name, email: user.email, role: user.role }; }
  logout(token?: string) { if (token) this.sessions.delete(token); return { ok: true }; }
  requireAdmin(token?: string) { const user = this.authenticate(token); if (user.role !== 'admin') throw new ForbiddenException('Это действие доступно только администратору'); return user; }
  getSchedule() { return this.store; }
  async createShift(input: Omit<Shift, 'id'>) {
    const person = this.store.staff.find(s => s.id === input.staffId);
    if (!person) throw new NotFoundException('Сотрудник не найден');
    if (!Number.isInteger(input.weekday) || input.weekday < 0 || input.weekday > 6 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.endTime) || input.startTime >= input.endTime) throw new BadRequestException('Проверьте день и время смены');
    if (this.store.shifts.some(s => s.staffId === input.staffId && s.weekday === input.weekday && input.startTime < s.endTime && input.endTime > s.startTime)) throw new BadRequestException('Это время пересекается с другой сменой');
    const shift = { ...input, id: `${input.staffId}-${input.weekday}-${Date.now()}` };
    this.store.shifts.push(shift); await this.persist(); return shift;
  }
  async deleteShift(id: string) { const next = this.store.shifts.filter(s => s.id !== id); if (next.length === this.store.shifts.length) throw new NotFoundException('Смена не найдена'); this.store.shifts = next; await this.persist(); return { ok: true }; }
  async createDayOff(input: Omit<DayOff, 'id'>) {
    if (!this.store.staff.some(s => s.id === input.staffId)) throw new NotFoundException('Сотрудник не найден');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(Date.parse(`${input.date}T00:00:00`))) throw new BadRequestException('Укажите корректную дату');
    if (this.store.daysOff.some(d => d.staffId === input.staffId && d.date === input.date)) throw new BadRequestException('Выходной уже добавлен');
    const dayOff = { ...input, id: `${input.staffId}-${input.date}` }; this.store.daysOff.push(dayOff); await this.persist(); return dayOff;
  }
  async deleteDayOff(id: string) { const next = this.store.daysOff.filter(d => d.id !== id); if (next.length === this.store.daysOff.length) throw new NotFoundException('Выходной не найден'); this.store.daysOff = next; await this.persist(); return { ok: true }; }
  async addStaff(input: { name: string; role: string }) {
    const name = input.name?.trim(); const role = input.role?.trim(); if (!name || name.length > 60 || !role || role.length > 60) throw new BadRequestException('Укажите имя и должность (до 60 символов)');
    const colors = ['#c97659','#8c9875','#8c78a2','#628595','#c29855'];
    const staff = { id: `s${Date.now()}`, name, role, color: colors[this.store.staff.length % colors.length] }; this.store.staff.push(staff); await this.persist(); return staff;
  }
  async removeStaff(id: string) { if (!this.store.staff.some(s => s.id === id)) throw new NotFoundException('Сотрудник не найден'); this.store.staff = this.store.staff.filter(s => s.id !== id); this.store.shifts = this.store.shifts.filter(s => s.staffId !== id); this.store.daysOff = this.store.daysOff.filter(d => d.staffId !== id); await this.persist(); return { ok: true }; }
}
