import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

export enum ExpenseCategory {
  FUEL = 'fuel',
  MAINTENANCE = 'maintenance',
  ACCOUNTING = 'accounting',
  SALARY = 'salary',
  TOLL = 'toll',
  OTHER = 'other',
}

@Entity('expenses')
export class Expense {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  amount: number;

  @Column({ default: 'EUR' })
  currency: string;

  @Column({ type: 'enum', enum: ExpenseCategory, default: ExpenseCategory.OTHER })
  category: ExpenseCategory;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'date' })
  date: Date;

  @Column({ nullable: true })
  receiptUrl: string;

  @Column({ nullable: true })
  publicId: string;

  @Column({ nullable: true })
  resourceType: string;

  @Column({ nullable: true })
  cloudinaryType: string;

  @Column({ nullable: true })
  format: string;

  @Column({ nullable: true })
  originalFilename: string;

  @Column({ default: false })
  tnasDownloaded: boolean;

  @Column({ nullable: true })
  uploadedById: string;

  // Attribution: who/what the cost belongs to. Without these an expense can
  // only be reported company-wide, which is what made per-truck and per-trip
  // profitability wrong.
  @Column({ nullable: true })
  truckId: string;

  @Column({ nullable: true })
  trailerId: string;

  @Column({ nullable: true })
  driverId: string;

  @Column({ nullable: true })
  tripId: string;

  @Column({ nullable: true })
  orderId: string;

  @Column({ nullable: true })
  supplierName: string;

  @Column({ nullable: true })
  supplierInvoiceId: string;

  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  vatAmount: number;

  @Column({ type: 'decimal', precision: 5, scale: 2, nullable: true })
  vatRate: number;

  @Column({ nullable: true })
  vatType: string;

  @Column({ type: 'decimal', precision: 14, scale: 6, nullable: true })
  fxRate: number;

  @Column({ nullable: true })
  originalCurrency: string;

  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  originalAmount: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
