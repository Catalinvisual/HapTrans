import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Version of every record that the TMS can edit, kept in one table instead of a
 * column on every entity. It answers two questions for any screen:
 *  - who wrote the record last, and when;
 *  - is the copy this user loaded still the current one.
 *
 * A record with no row here is version 0 (never edited from the TMS).
 */
@Entity('record_activity')
@Index(['entityType', 'entityId'], { unique: true })
export class RecordActivity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Entity name the TMS uses in the UI, e.g. 'Order', 'Truck', 'TripStop'. */
  @Column()
  entityType: string;

  @Column('uuid')
  entityId: string;

  @Column({ type: 'int', default: 1 })
  version: number;

  @Column({ type: 'uuid', nullable: true })
  updatedById: string | null;

  @Column({ type: 'varchar', nullable: true })
  updatedByName: string | null;

  @Column({ type: 'timestamp', default: () => 'now()' })
  updatedAt: Date;
}
