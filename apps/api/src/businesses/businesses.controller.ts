import { Controller, Get, Param, Query } from '@nestjs/common';
import { AvailabilityQuerySchema, SlugSchema, type Availability, type AvailabilityQuery, type Business, type BusinessSummary } from '@gahunda/contract';
import { Public } from '../auth/access.js';
import { AvailabilityService } from './availability.service.js';
import { BusinessesService } from './businesses.service.js';

@Public()
@Controller('businesses')
export class BusinessesController {
  constructor(
    private readonly businesses: BusinessesService,
    private readonly free: AvailabilityService,
  ) {}

  @Get()
  list(): Promise<BusinessSummary[]> {
    return this.businesses.list();
  }

  @Get(':business')
  read(@Param('business', { schema: SlugSchema }) slug: string): Promise<Business> {
    return this.businesses.read(slug);
  }

  @Get(':business/availability')
  availability(@Param('business', { schema: SlugSchema }) slug: string, @Query({ schema: AvailabilityQuerySchema }) query: AvailabilityQuery): Promise<Availability> {
    return this.free.of(slug, query);
  }
}
