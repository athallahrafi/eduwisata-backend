/**
 * Google Canonical API Status Codes (google.rpc.Code) mapped to HTTP Status Codes
 * Reference: https://cloud.google.com/apis/design/errors
 */
export const GOOGLE_STATUS = {
  OK: { httpCode: 200, status: 'OK' },
  CREATED: { httpCode: 201, status: 'OK' },
  INVALID_ARGUMENT: { httpCode: 400, status: 'INVALID_ARGUMENT' },
  UNAUTHENTICATED: { httpCode: 401, status: 'UNAUTHENTICATED' },
  PERMISSION_DENIED: { httpCode: 403, status: 'PERMISSION_DENIED' },
  NOT_FOUND: { httpCode: 404, status: 'NOT_FOUND' },
  ALREADY_EXISTS: { httpCode: 409, status: 'ALREADY_EXISTS' },
  FAILED_PRECONDITION: { httpCode: 400, status: 'FAILED_PRECONDITION' },
  OUT_OF_RANGE: { httpCode: 413, status: 'OUT_OF_RANGE' },
  RESOURCE_EXHAUSTED: { httpCode: 429, status: 'RESOURCE_EXHAUSTED' },
  INTERNAL: { httpCode: 500, status: 'INTERNAL' },
  UNAVAILABLE: { httpCode: 503, status: 'UNAVAILABLE' },
}
