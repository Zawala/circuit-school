// Package curriculumexport downloads the live curriculum in the upload format.
package curriculumexport

import (
	"bytes"
	"encoding/json"

	"go.laravel.com/web"

	"app/course"
	"app/services"
)

// Show is a backup, and the starting point for changing what exists: download, edit, upload.
func Show(r *web.Request) *web.Response {
	c, err := services.From(r).Curriculum.Current(r)
	if err != nil {
		return web.Fail(err)
	}
	docs := make([]course.MissionDoc, 0, len(c.List))
	for _, s := range c.List {
		docs = append(docs, c.Docs[s.ID])
	}
	out, err := json.MarshalIndent(map[string]any{"modes": c.Modes, "tracks": c.Tracks, "missions": docs}, "", "  ")
	if err != nil {
		return web.Fail(err)
	}
	return web.Attachment("circuit-school-curriculum.json", bytes.NewReader(out))
}
