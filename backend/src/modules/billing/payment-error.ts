import { HttpException } from '@nestjs/common';
export class PaymentError extends HttpException {
  constructor(
    readonly paymentCode: string,
    status = 409,
  ) {
    super(paymentCode, status);
  }
}
