import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';
import { SignInSchema, type Me, type SignIn } from '@gahunda/contract';
import { RateLimit } from '../limits/rate-limit.guard.js';
import { CurrentUser, Public, SignedIn, type SignedInUser } from './access.js';
import { SessionsService } from './sessions.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly sessions: SessionsService) {}

  @Public()
  @RateLimit({ name: 'sign-in', times: 20, seconds: 600 })
  @Post('sign-in')
  @HttpCode(204)
  async signIn(@Body({ schema: SignInSchema }) body: SignIn, @Res({ passthrough: true }) res: NodeResponse): Promise<void> {
    res.setHeader('set-cookie', await this.sessions.signIn(body));
  }

  @Public()
  @Post('sign-out')
  @HttpCode(204)
  async signOut(@Req() req: NodeRequest, @Res({ passthrough: true }) res: NodeResponse): Promise<void> {
    res.setHeader('set-cookie', await this.sessions.signOut(req.headers.cookie));
  }

  @SignedIn()
  @Get('me')
  me(@CurrentUser() user: SignedInUser): Me {
    return { email: user.email, name: user.name, businesses: user.memberships.map((m) => ({ ...m.business, role: m.role })) };
  }
}
