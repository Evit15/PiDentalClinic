import { HttpException } from '@nestjs/common';
export class BookingError extends HttpException {
  constructor(
    readonly bookingCode: string,
    status = 409,
  ) {
    super(bookingCode, status);
  }
}
