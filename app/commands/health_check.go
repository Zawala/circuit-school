package commands

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"time"

	"go.laravel.com/console"
)

// HealthCheck asks the running server for /up. Container health checks use it, since the image has no shell or curl.
type HealthCheck struct{}

func (*HealthCheck) Name() string        { return "health:check" }
func (*HealthCheck) Description() string { return "Check that the server on this machine answers /up" }

func (*HealthCheck) Run(ctx context.Context, c *console.Console) error {
	port := os.Getenv("SERVER_PORT")
	if port == "" {
		port = "8000"
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://127.0.0.1:"+port+"/up", nil)
	if err != nil {
		return err
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("/up answered %s", res.Status)
	}
	return nil
}
