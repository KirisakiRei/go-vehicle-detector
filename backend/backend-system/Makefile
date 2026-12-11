.PHONY: run migrate-up migrate-down test vet build

run:
	go run ./cmd/server/main.go

migrate-up:
	go run ./cmd/migrate/main.go up

migrate-down:
	go run ./cmd/migrate/main.go down

test:
	go test -v -race -cover ./...

vet:
	go vet ./...

build:
	go build -o bin/server ./cmd/server/main.go
	go build -o bin/migrate ./cmd/migrate/main.go
