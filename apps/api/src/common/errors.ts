import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common"

// Stable machine-readable codes; the web app maps them to Turkish messages.
export const unauthorized = (code = "UNAUTHENTICATED") => new UnauthorizedException({ code })
export const forbidden = (code = "FORBIDDEN") => new ForbiddenException({ code })
export const notFound = (code = "NOT_FOUND") => new NotFoundException({ code })
export const conflict = (code: string) => new ConflictException({ code })
export const badRequest = (code: string) => new BadRequestException({ code })
