# Circuit School

Circuit School is a personal learning assistant for systems architecture and AI engineering. Practice both subjects through interactive missions and case studies.

Open [dist/index.html](dist/index.html) in your browser to play. The HTML, JavaScript, and styles are bundled in the `dist` folder. Keep those files together.

## Screenshots

### Mission control

![Mission control with the Systems Design and AI Engineering tracks above the mission library](docs/screenshots/mission-control.png)

### Decision feedback

![A correct answer with its explanation and an everyday example](docs/screenshots/decision-feedback.png)

### Mission complete

![Mission score with Next mission, Replay mission and My progress buttons](docs/screenshots/mission-complete.png)

## Run on localhost

For a consistent address for saved progress, open a terminal in the folder containing this README and run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [Circuit School on localhost](http://127.0.0.1:8000/). Press Ctrl+C in the terminal to stop the server.

## Play and resume

Choose **Systems Design** or **AI Engineering**. Select **Start mission** or pick a level and mission from the library. The NVIDIA case studies are available in both tracks.

The game saves answers and progress in your browser. Return using the same browser profile and address to resume each track or review missed questions under **My progress**. Opening the HTML file directly and playing on localhost use separate saves.
