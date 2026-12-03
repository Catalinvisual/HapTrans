import { Test, TestingModule } from '@nestjs/testing';
import { EntityManager } from 'typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersService } from './users/users.service';
import { RoutingService } from './routing/routing.service';
import { PricingService } from './pricing/pricing.service';
import { PricingRulesService } from './pricing/pricing-rules.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        { provide: EntityManager, useValue: {} },
        { provide: UsersService, useValue: {} },
        { provide: RoutingService, useValue: {} },
        PricingService,
        { provide: PricingRulesService, useValue: {} },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });
  });
});
