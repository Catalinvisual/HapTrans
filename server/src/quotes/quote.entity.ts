import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, OneToMany } from 'typeorm';
import { QuoteReply } from './quote-reply.entity';

export enum QuoteStatus {
  NEW = 'new',
  REVIEWING = 'reviewing',
  CONTACTED = 'contacted',
  QUOTED = 'quoted',
  ACCEPTED = 'accepted',
  REJECTED = 'rejected',
}

@Entity('quote_requests')
export class QuoteRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  companyName: string;

  @Column({ nullable: true })
  contactPerson: string;

  @Column()
  phone: string;

  @Column()
  email: string;

  @Column({ nullable: true })
  preferredContactMethod: string;

  @Column()
  loadingLocation: string;

  @Column()
  unloadingLocation: string;

  @Column({ nullable: true })
  loadingDate: string;

  @Column({ nullable: true })
  loadingTime: string;

  @Column({ nullable: true })
  unloadingDate: string;

  @Column({ nullable: true })
  unloadingTime: string;

  @Column({ nullable: true })
  cargoType: string;

  @Column({ nullable: true })
  cargoWeightKg: string;

  @Column({ nullable: true })
  numberOfPallets: string;

  @Column({ nullable: true })
  cargoVolumeM3: string;

  @Column({ default: false })
  isUrgent: boolean;

  @Column({ nullable: true })
  truckType: string;

  @Column({ nullable: true })
  temperatureRequired: string;

  @Column({ type: 'text', nullable: true })
  notes: string;

  @Column({ nullable: true })
  attachmentUrl: string;

  @Column({ nullable: true })
  estimatedPrice: string;

  // Numeric estimate, so nothing downstream has to parse a formatted price.
  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  estimatedPriceAmount: number;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  estimatedPriceMin: number;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  estimatedPriceMax: number;

  /** Language the customer chose for the offer document. */
  @Column({ nullable: true })
  quoteLanguage: string;

  @Column({ nullable: true })
  distanceKm: string;

  @Column({ default: false })
  hasCalculation: boolean;

  @Column({ type: 'boolean', default: false, nullable: true })
  adrSurcharge: boolean;

  @Column({ type: 'boolean', default: false, nullable: true })
  frigoSurcharge: boolean;

  @Column({ type: 'boolean', default: false, nullable: true })
  urgentSurcharge: boolean;

  @Column({ type: 'boolean', default: false, nullable: true })
  tailLiftSurcharge: boolean;

  @Column({ type: 'boolean', default: false, nullable: true })
  nightSurcharge: boolean;

  @Column({ type: 'boolean', default: false, nullable: true })
  weekendSurcharge: boolean;

  @Column({ type: 'boolean', default: false, nullable: true })
  holidaySurcharge: boolean;

  @Column({ type: 'enum', enum: QuoteStatus, default: QuoteStatus.NEW })
  status: QuoteStatus;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @OneToMany(() => QuoteReply, reply => reply.quoteRequest)
  replies: QuoteReply[];
}
