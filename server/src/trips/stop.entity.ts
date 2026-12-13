import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, CreateDateColumn, UpdateDateColumn, OneToMany } from 'typeorm';
import { Trip } from './trip.entity';
import { StopTask } from './stop-task.entity';
import { Company } from '../companies/company.entity';

export enum StopStatus {
  PENDING = 'pending',
  ARRIVED = 'arrived',
  COMPLETED = 'completed',
}

@Entity('stops')
export class Stop {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Company, { nullable: true, onDelete: 'CASCADE' })
  company: Company;

  @ManyToOne(() => Trip, (trip) => trip.stops, { onDelete: 'CASCADE' })
  trip: Trip;

  @Column({ type: 'int', default: 1 })
  sequence: number; // e.g. 1, 2, 3 (renamed from orderIndex)

  @Column({ nullable: true })
  address: string;

  @Column({ nullable: true })
  companyName: string;

  @Column({ nullable: true })
  country: string;

  @Column({ nullable: true })
  city: string;

  @Column({ nullable: true })
  postalCode: string;

  @Column({ nullable: true })
  contactPerson: string;

  @Column({ nullable: true })
  phone: string;

  @Column({ nullable: true })
  email: string;

  @Column({ nullable: true })
  timeZone: string;

  @Column({ nullable: true })
  reference: string;

  @Column({ nullable: true, type: 'text' })
  notes: string;

  @Column({ nullable: true, type: 'decimal', precision: 10, scale: 6 })
  latitude: number;

  @Column({ nullable: true, type: 'decimal', precision: 10, scale: 6 })
  longitude: number;

  @Column({ type: 'varchar', default: 'pending' })
  status: string;

  @Column({ type: 'timestamp', nullable: true })
  timeWindowMin: Date;

  @Column({ type: 'timestamp', nullable: true })
  timeWindowMax: Date;

  @Column({ nullable: true })
  type: string; // 'pickup' | 'delivery'

  @Column({ type: 'timestamp', nullable: true })
  eta: Date; // Estimated Time of Arrival

  @Column({ type: 'timestamp', nullable: true })
  ata: Date; // Actual Time of Arrival

  @Column({ nullable: true })
  etaStatus: string; // 'on_time', 'delayed'

  @Column({ nullable: true })
  distanceToStopKm: number;

  // What happens at this stop, independent of the order totals: a multi-stop
  // trip can load part of the cargo here and wait for a specific time.
  @Column({ type: 'int', nullable: true })
  waitingMinutes: number;

  @Column({ type: 'int', nullable: true })
  pallets: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  weightKg: number;

  @Column({ type: 'decimal', precision: 8, scale: 2, nullable: true })
  ldm: number;

  @Column({ type: 'timestamp', nullable: true })
  completedAt: Date;

  // Operational milestones reported by the driver, kept next to the arrival and
  // completion timestamps so the TMS shows when work actually happened.
  @Column({ type: 'timestamp', nullable: true })
  loadingStartedAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  unloadingStartedAt: Date;

  @OneToMany(() => StopTask, (task) => task.stop, { eager: true, cascade: true })
  tasks: StopTask[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  /** Optimistic lock for edits made from two TMS sessions at the same time. */
  @Column({ type: 'int', default: 1 })
  version: number;
}
