import { Injectable } from '@nestjs/common';
import { Public } from '../auth/access.js';

/** Lab 28 opens the desk to other people's assistants here. */
@Public()
@Injectable()
export class GahundaMcpTools {}
