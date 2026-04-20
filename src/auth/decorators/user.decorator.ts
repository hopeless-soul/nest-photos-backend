import { createParamDecorator, ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { JwtPayload } from "../interfaces/jwt-payload.interface";

export const CurrentUser = createParamDecorator(
    (
        data: unknown,
        ctx: ExecutionContext
    ): JwtPayload => {
        const req = ctx.switchToHttp().getRequest();
        if (!req.user) {
            throw new UnauthorizedException('User not authenticated');
        }
        return req.user as JwtPayload;
    }
)