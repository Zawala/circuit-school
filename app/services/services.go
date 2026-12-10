package services

import (
	"context"

	laravel "go.laravel.com"
	"go.laravel.com/config"

	"app/accounts"
	"app/curriculum"
)

type Services struct {
	Accounts   accounts.Policy
	Curriculum *curriculum.Store
}

func New(env *config.Env, app *laravel.App) Services {
	return Services{
		Accounts:   accounts.NewPolicy(env.String("ADMIN_EMAIL", ""), env.String("GOOGLE_WORKSPACE_DOMAINS", "")),
		Curriculum: curriculum.NewStore(curriculum.Seed),
	}
}

func From(ctx context.Context) *Services {
	return laravel.ServicesOf[*Services](ctx)
}
