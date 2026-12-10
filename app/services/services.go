package services

import (
	"context"

	laravel "go.laravel.com"
	"go.laravel.com/config"

	"app/curriculum"
)

type Services struct {
	Curriculum *curriculum.Store
}

func New(env *config.Env, app *laravel.App) Services {
	return Services{
		Curriculum: curriculum.NewStore(curriculum.Seed),
	}
}

func From(ctx context.Context) *Services {
	return laravel.ServicesOf[*Services](ctx)
}
