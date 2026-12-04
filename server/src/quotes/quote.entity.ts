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

  // Server-side price, written only by a trusted calculation. It is the only
  // figure an order may inherit when no offer version was accepted.
  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  estimatedPriceAmount: number;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  estimatedPriceMin: number;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  estimatedPriceMax: number;

  // What the visitor typed or saw in the website calculator. It is stored for
  // context only and is never treated as a calculated or guaranteed price.
  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  clientEstimateAmount: number;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  clientEstimateMin: number;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  clientEstimateMax: number;

  /** Where the stored estimate came from: `client` (untrusted) or null. */
  @Column({ nullable: true })
  estimateSource: string;

  /** `server` when `estimatedPrice*` was produced by the Pricing Engine. */
  @Column({ nullable: true })
  priceSource: string;

  /** Version of the pricing rules used for that server price. */
  @Column({ nullable: true })
  priceRulesVersion: string;

  /** Language the customer chose for the offer document. */
  @Column({ nullable: true })
  quoteLanguage: string;

  /**
   * Readable, unique offer number (`HC-Q-2026-0007`), allocated when the quote
   * arrives. It is printed on the offer and used in the PDF file name; every
   * revision of the offer keeps it and only the version number changes.
   */
  @Column({ nullable: true })
  quoteNumber: string;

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

  /** Owning company. Null keeps legacy rows in the default company. */
  @Column({ type: 'uuid', nullable: true })
  companyId: string;

  @Column({ type: 'enum', enum: QuoteStatus, default: QuoteStatus.NEW })
  status: QuoteStatus;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @OneToMany(() => QuoteReply, reply => reply.quoteRequest)
  replies: QuoteReply[];
}
