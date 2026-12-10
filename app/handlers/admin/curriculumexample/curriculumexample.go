// Package curriculumexample downloads an example curriculum upload.
package curriculumexample

import (
	"bytes"

	"go.laravel.com/web"

	"app/course"
)

func Show(r *web.Request) *web.Response {
	return web.Attachment("circuit-school-example.json", bytes.NewReader(course.ExampleUpload))
}
