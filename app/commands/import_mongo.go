package commands

import (
	"context"
	"flag"
	"fmt"
	"os"
	"time"

	"go.laravel.com/console"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"app/mongoimport"
	"app/services"
)

// ImportMongo moves the previous hosted edition's MongoDB data into this application's database.
type ImportMongo struct {
	uri      string
	database string
	dryRun   bool
}

func (*ImportMongo) Name() string { return "mongo:import" }
func (*ImportMongo) Description() string {
	return "Import learners, runs and the curriculum from the previous MongoDB deployment"
}

func (m *ImportMongo) Flags(flags *flag.FlagSet) {
	flags.StringVar(&m.uri, "uri", "", "MongoDB connection string, such as mongodb://circuit_app:PASSWORD@localhost:27017/?authSource=circuit_school (default $MONGO_IMPORT_URI)")
	flags.StringVar(&m.database, "database", "circuit_school", "MongoDB database name")
	flags.BoolVar(&m.dryRun, "dry-run", false, "Read MongoDB and report what would be imported, without writing")
}

func (m *ImportMongo) Run(ctx context.Context, c *console.Console) error {
	if m.uri == "" {
		// Reading it from the environment keeps the password out of the process list.
		m.uri = os.Getenv("MONGO_IMPORT_URI")
	}
	if m.uri == "" {
		return fmt.Errorf("pass --uri or set MONGO_IMPORT_URI to the MongoDB connection string")
	}
	client, err := mongo.Connect(options.Client().ApplyURI(m.uri).SetTimeout(30 * time.Second))
	if err != nil {
		return err
	}
	defer client.Disconnect(context.WithoutCancel(ctx))

	dump, err := mongoimport.Read(ctx, client.Database(m.database))
	if err != nil {
		return fmt.Errorf("reading MongoDB: %w", err)
	}
	missions := 0
	if dump.Curriculum != nil {
		missions = len(dump.Curriculum.Missions)
	}
	c.Infof("MongoDB holds %d learners, %d runs, %d missions and %d curriculum uploads.", len(dump.Users), len(dump.Runs), missions, len(dump.Uploads))
	if m.dryRun {
		return nil
	}

	report, err := mongoimport.Load(ctx, dump)
	if err != nil {
		return err
	}
	for _, s := range report.Skipped {
		c.Warnf("Skipped %s.", s)
	}
	if err := services.From(ctx).Curriculum.Sync(ctx); err != nil {
		return err
	}
	c.Successf("Imported %d learners, %d runs, %d tracks, %d missions and %d curriculum uploads.",
		report.Users, report.Runs, report.Tracks, report.Missions, report.Uploads)
	return nil
}
