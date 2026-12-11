package dto

type PaginationQuery struct {
	Page    int    `form:"page,default=1" binding:"omitempty,min=1"`
	PerPage int    `form:"per_page,default=20" binding:"omitempty,min=1,max=100"`
	Search  string `form:"search" binding:"omitempty,max=120"`
	SortBy  string `form:"sort_by" binding:"omitempty,max=64"`
	Order   string `form:"order,default=desc" binding:"omitempty,oneof=asc desc"`
}
