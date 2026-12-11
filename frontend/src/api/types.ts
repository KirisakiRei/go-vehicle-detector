export interface PaginationMeta {
  current_page: number;
  per_page: number;
  total_items: number;
  total_pages: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  message: string;
  data: T;
  meta: PaginationMeta | null;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  error: string;
  details: unknown;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: PaginationMeta;
}
