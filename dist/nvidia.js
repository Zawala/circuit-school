// These cases share the same mission IDs, scoring rules and review flow as the core curriculum.
const readings = {
  rack: ['Vera Rubin rack topology', 'https://docs.nvidia.com/dccpu/vera-mn-perf-tuning-guide/system.html'],
  hardware: ['DGX Vera Rubin hardware guide', 'https://docs.nvidia.com/dgx/dgxvr-user-guide/hardware.html'],
  orin: ['Jetson AGX Orin developer kit guide', 'https://docs.nvidia.com/jetson/agx-orin-devkit/user-guide/howto.html'],
  thor: ['Jetson Thor power and thermal management', 'https://docs.nvidia.com/jetson/archives/r39.2/DeveloperGuide/SD/PlatformPowerAndPerformance/JetsonThor.html'],
  models: ['Jetson Thor model benchmarks and configurations', 'https://developer.nvidia.com/blog/introducing-nvidia-jetson-thor-the-ultimate-platform-for-physical-ai'],
  dynamo: ['Dynamo disaggregated serving guide', 'https://docs.nvidia.com/dynamo/user-guides/disaggregated-serving'],
  epd: ['Multimodal encode, prefill and decode', 'https://developer.nvidia.com/blog/when-to-use-encode-prefill-decode-disaggregation-to-accelerate-multimodal-model-serving/'],
  draft: ['Speculative decoding in NVIDIA NIM', 'https://docs.nvidia.com/nim/large-language-models/advanced-use-cases/speculative-decoding'],
  nvl72: ['Vera Rubin NVL72 specifications', 'https://www.nvidia.com/en-us/data-center/vera-rubin-nvl72/'],
  router: ['Dynamo router design', 'https://docs.nvidia.com/dynamo/design-docs/component-design/router-design'],
  mmroute: ['Dynamo multimodal KV routing', 'https://docs.nvidia.com/dynamo/multimodal/multimodal-kv-routing'],
  bench: ['Jetson benchmarks', 'https://developer.nvidia.com/embedded/jetson-benchmarks']
};
TRACKS.systems.topics.push(['rubin','Vera Rubin · Rack-scale systems'],['jetson','Jetson · Edge systems']);
TRACKS.ai.topics.push(['dynamo','Dynamo · Distributed inference'],['physical','Jetson · Vision-language models']);

function nvidiaCase(track, topic, mode, sources, title, briefing, decisions) {
  mission(track, topic, mode, title, briefing, decisions);
  MISSIONS[[track,topic,mode].join('-')].readings = sources.map(key=>readings[key]);
}

nvidiaCase('systems','rubin',0,['rack','hardware'],'Map a Vera Rubin rack',
  'A model is too large for one GPU. On a Vera Rubin NVL72, each of 18 compute trays houses two Vera CPUs and four Rubin GPUs. NVLink 6 connects the GPUs across the rack. A process running on one tray sees its local hardware, while distributed workers can cooperate across trays. Think of three separate boundaries: the host, the GPU fabric, and the rack uplink.', [
  {
    prompt: "One host reports four GPU packages. What should you check before declaring a rack fault?",
    options: [
      {
        label: "Inventory the other compute trays",
        feedback: "A tray runs its own operating system, so its inventory should list four GPU packages. Collect the counts from all 18 trays and investigate any tray that falls short of four."
      },
      {
        label: "Replace the NVLink switch tray",
        feedback: "The switch carries traffic between GPUs. Seeing the expected four on one host gives you no evidence that the switch has failed, and replacing it could interrupt healthy work."
      },
      {
        label: "Start 72 workers on this host",
        feedback: "Workers are software processes. Starting 72 on a four-GPU host makes them compete for the same local devices unless the job also places workers on the other hosts."
      }
    ],
    example: "A school librarian counts 24 atlases in her branch. The district owns 120 across five branches, so she checks the other four branches’ inventories before reporting books missing."
  },
  {
    prompt: "Eight GPU workers exchange partial sums after each layer. Where can all eight share the rack GPU fabric?",
    options: [
      {
        label: "On two four-GPU trays in one NVL72",
        feedback: "Two trays supply eight distinct GPUs, and the rack’s NVLink fabric connects them across the tray boundary. Each GPU can contribute its partial sum without sending it across the rack uplink."
      },
      {
        label: "On a single compute tray, using its four GPUs twice",
        feedback: "You can schedule two workers per GPU, but they share compute and memory on four devices. That changes both the resources available to the job and the communication pattern you set out to measure."
      },
      {
        label: "Split four and four across two independent racks",
        feedback: "Splitting the workers gives you eight GPUs, but some partial sums now travel between racks. Timing this layout includes a scale-out network that the one-rack placement avoids."
      }
    ],
    example: "An eight-person choir needs eight singers who can hear one another. Two rows of four in the same hall work. Giving four singers two parts each changes the performance, and a group in a second building needs a relay."
  },
  {
    prompt: "Which measurement captures the cost of those exchanges?",
    options: [
      {
        label: "Time the reduction at the model’s message sizes",
        feedback: "The next layer needs the combined result, so time an actual reduction with the same number of ranks, placement and message sizes. Its elapsed time includes moving partial sums and waiting for participants."
      },
      {
        label: "Time a CPU memory copy",
        feedback: "A fast copy between CPU memory buffers can coexist with a slow exchange among GPUs. The copy skips both the collective’s network route and the wait for other ranks."
      },
      {
        label: "Divide model size by the rack’s peak bandwidth",
        feedback: "Dividing by peak bandwidth assumes that the whole model crosses one ideal link. Each reduction moves particular partial results, and even a small message can spend time waiting for the last rank."
      }
    ],
    example: "To time election reporting, ask when the returning officer receives every district’s subtotal. Timing one clerk copying figures overlooks the courier route and the final district that holds up the count."
  }
]);

nvidiaCase('systems','rubin',1,['rack'],'Find the slow rank',
  'A rank is one participating process in a distributed job. Every rank must reach the gradient reduction before the step ends. A Vera Rubin job runs well within one rack and slows when spread across two. NVLink handles the rack-local GPU exchanges. ConnectX-9 carries east-west traffic between racks. BlueField-4 serves a separate infrastructure path.', [
  {
    prompt: "Which experiment best isolates the new boundary?",
    options: [
      {
        label: "Hold rank count and message size fixed, then vary placement",
        feedback: "Use the same workers and send the same number of bytes, first within one rack and then across two. A repeatable change in collective time gives you a reason to investigate the inter-rack path."
      },
      {
        label: "Double both rack count and batch size",
        feedback: "Changing batch size changes the computation each worker performs before it can join the reduction. If the step slows down, the comparison cannot tell which change caused it."
      },
      {
        label: "Benchmark storage read speed from each of the racks",
        feedback: "A storage test helps when ranks stall while loading data. Here the observed delay is in an exchange of partial results, which can be slow even when every storage read is fast."
      }
    ],
    example: "A rowing coach times the same crew over the same distance on two stretches of river to see how a bend affects the time. Changing the crew as well would make the difference harder to explain."
  },
  {
    prompt: "One cross-rack rank trails its peers. What should you correlate?",
    options: [
      {
        label: "Its CPU, GPU and NIC placement with link counters",
        feedback: "Follow the slow rank from its CPU and GPU to the network interface it actually uses. If the late steps coincide with contention on that link, you have a specific path to retest."
      },
      {
        label: "Rack-wide average GPU temperature alone",
        feedback: "A hot device can slow a rank, but averaging temperatures across the rack can hide it. That average also gives you no way to check whether this rank waited on a busy network link."
      },
      {
        label: "Peak throughput measured on its management port",
        feedback: "The management port handles administrative traffic. A good result there can coexist with a busy ConnectX link carrying the rank’s partial sums."
      }
    ],
    example: "One delivery route is always late. Trace that van from its loading bay to its exit and compare departure times with congestion at that gate. The average speed of all vans can hide a queue affecting just one."
  },
  {
    prompt: "Moving the rank reduces its delay but the step stays slow. What next?",
    options: [
      {
        label: "Trace all ranks to find the new last arrival",
        feedback: "Line up the ranks’ arrival and completion times again after the move. If one rank now finishes at 90 ms and another at 110 ms, the step still has to wait until at least 110 ms."
      },
      {
        label: "Multiply the rank’s speedup by the rank count",
        feedback: "Multiplication would count the same interval once per concurrent worker. Saving 20 ms on one rank releases the group early only to the extent that this rank was holding everyone else up."
      },
      {
        label: "Declare the placement change ineffective and revert it",
        feedback: "A faster rank can simply start waiting for a second bottleneck. Reverting immediately would discard a measured improvement before you find out what now sets step time."
      }
    ],
    example: "A quartet can leave rehearsal only when every instrument is packed. Giving the cellist a faster case saves her five minutes, but if the harpist still finishes last, the van leaves at the same time."
  }
]);

nvidiaCase('systems','rubin',2,['hardware','rack'],'Keep inference alive during rack maintenance',
  'Your fleet serves catalog questions on Vera Rubin racks. The exercise assumes each replica reserves eight whole GPUs inside one NVLink domain and serves 40 requests per second at the required latency. Peak demand is 600 requests per second. An entire rack must be drainable. Ignore non-GPU limits for the initial estimate.', [
  {
    prompt: "How many complete replicas fit in one healthy NVL72 under these assumptions?",
    options: [
      {
        label: "9",
        feedback: "One replica needs a whole group of eight GPUs in the rack. Nine such groups use all 72 GPUs, so a tenth has nowhere to run under the exercise’s placement rule."
      },
      {
        label: "18",
        feedback: "Eighteen counts four-GPU trays. A replica occupies the equivalent of two trays, so assigning one replica to each tray promises twice the available capacity."
      },
      {
        label: "8",
        feedback: "Eight is the number of GPUs each replica consumes. Eight replicas would occupy 64 slots and leave exactly enough space for one more."
      }
    ],
    example: "A festival has 72 chairs and seats teams of eight together. After eight teams sit down there are eight chairs left, enough for a ninth team."
  },
  {
    prompt: "How many racks cover peak demand with one rack drained?",
    options: [
      {
        label: "3",
        feedback: "At 40 requests per second, 600 needs 15 replicas. Two racks must remain available to host them, so install three. The 18 possible surviving replicas can handle 720 requests per second if ready."
      },
      {
        label: "2",
        feedback: "Two full racks can serve the peak on an ordinary day. Draining either leaves nine replicas and just 360 requests per second, so 240 requests per second of peak demand have no capacity."
      },
      {
        label: "15",
        feedback: "Fifteen is the required number of replicas. With nine per rack, one whole spare rack covers maintenance without reserving a separate rack for every replica."
      }
    ],
    example: "A ferry carries 40 passengers per trip and nine ferries berth at each dock. To send 600 people in one wave during a dock closure, two docks must still be open, so the port needs three."
  },
  {
    prompt: "A drain passes throughput tests but users wait on their first token. What did sizing overlook?",
    options: [
      {
        label: "Warm model and context state plus queueing during traffic shifts",
        feedback: "A surviving replica may spend time loading weights or rebuilding context while incoming requests queue. Time the first token during the handover, including requests that arrive before the new capacity is ready."
      },
      {
        label: "The number of physical GPUs in an empty rack",
        feedback: "Counting GPU slots helps predict the eventual serving rate. Two fleets with identical slot counts can have very different first-token waits if only one keeps its replacement replicas warm."
      },
      {
        label: "The arithmetic of average output length alone",
        feedback: "Output length can affect how long existing work occupies workers. Its mean cannot show when the traffic shifted, which requests queued, or how long the affected replicas took to become ready."
      }
    ],
    example: "A restaurant closes one kitchen and sends diners to another with enough tables for everyone. If its ovens are cold when the diners arrive, the first plates can be late even though service catches up later."
  }
]);

nvidiaCase('systems','jetson',0,['orin','thor'],'Count frames on a Jetson',
  'A Jetson AGX Orin inspects packaging labels. A camera produces 30 frames each second. One serial worker takes 45 milliseconds per frame from capture handoff to result. Inspectors need the freshest view and permit skipped frames. A queue holds work when the camera outruns the worker.', [
  {
    prompt: "What happens to an unlimited queue at sustained load?",
    options: [
      {
        label: "It grows by roughly eight frames per second",
        feedback: "At 45 ms per frame a serial worker completes about 1,000 ÷ 45 = 22.2 frames each second. With 30 arriving, roughly 7.8 frames remain waiting after each additional second at this load."
      },
      {
        label: "It stays empty, since 45 ms is well under one second",
        feedback: "One second contains 30 arrivals, so the relevant gap is about 33 ms. The next frame arrives around 12 ms before the worker finishes the current one."
      },
      {
        label: "It drains at the camera rate of 30 frames a second",
        feedback: "For the queue to drain at 30 per second the worker would need to finish a frame every 33 ms on average. The camera can keep supplying frames even after the worker falls behind."
      }
    ],
    example: "A ticket collector handles 22 people per minute while 30 join the line. After five minutes about 40 people are still waiting, even though each ticket check takes only seconds."
  },
  {
    prompt: "Which policy best matches the freshness requirement?",
    options: [
      {
        label: "Bound the queue and replace stale waiting frames",
        feedback: "Keeping a recent waiting frame limits how far the next inspection trails the camera. This trades coverage for freshness, which the inspectors explicitly allow in this exercise."
      },
      {
        label: "Keep every frame and process in arrival order",
        feedback: "First-in, first-out preserves every label. With arrivals faster than inspections, each new result describes a package farther behind the one currently passing the camera."
      },
      {
        label: "Enlarge the buffer to hold a full minute of frames",
        feedback: "A minute of storage lets the backlog grow for longer. A frame at the back still waits behind all the older ones, so the display can become useless well before the buffer fills."
      }
    ],
    example: "A river observer receives fresh water-level readings faster than she can announce them. When she takes the microphone, reading the newest slip gives boat crews a current level. Reading the stack in order leaves them hearing old levels."
  },
  {
    prompt: "Which timestamp pair measures what inspectors experience?",
    options: [
      {
        label: "Capture time and result display time on a common clock",
        feedback: "Match each displayed result to its own capture timestamp. Subtracting timestamps from a common clock includes time waiting behind earlier frames as well as computing and displaying the result."
      },
      {
        label: "Inference start and inference finish for each frame",
        feedback: "This measures the worker while it is busy. A frame can spend two seconds in the queue and still record a healthy 45 ms inference time once work finally begins."
      },
      {
        label: "Application startup and the latest result display",
        feedback: "The startup time is shared by many frames. Your measured interval would grow throughout the shift even if each new frame appeared on screen immediately."
      }
    ],
    example: "A kitchen judges how long a guest waits by timing the same order from placement to the plate reaching the table. Timing only the frying leaves out the queue of tickets and the wait for a server."
  }
]);

nvidiaCase('systems','jetson',1,['thor','orin'],'Diagnose a warm Jetson Thor',
  'A camera pipeline passes a short bench test on Jetson Thor and misses deadlines after twenty minutes in its enclosure. Jetson power modes constrain available resources. Power capping or thermal management can lower clocks. The same symptom could also come from a growing input queue.', [
  {
    prompt: "Which evidence would distinguish the two causes?",
    options: [
      {
        label: "Align frame age and queue depth with tegrastats clock and temperature traces",
        feedback: "Put the measurements on one timeline. A clock drop followed by longer processing and then a growing queue suggests a device slowdown. A growing queue with steady service times points first toward demand."
      },
      {
        label: "Record the configured power mode and model version once at application startup",
        feedback: "The power mode sets limits under which the hardware can operate. Reading it once cannot tell you which clocks the device actually sustained after twenty minutes in the enclosure."
      },
      {
        label: "Measure the fastest single inference straight after a clean reboot of the device",
        feedback: "The fastest cold run is a best case taken before heat builds up. It can look identical for two stations even if only one falls behind during the shift."
      }
    ],
    example: "A bakery tracks trays arriving, time in the oven and oven temperature through the lunch rush. If trays back up while baking time stays steady, look at arrivals. If temperature falls first and each tray takes longer, test the oven."
  },
  {
    prompt: "Clocks fall near a thermal limit before queue depth rises. Which trial tests causality?",
    options: [
      {
        label: "Repeat the workload at the same power mode with improved cooling",
        feedback: "Keep the camera input, model and power mode fixed and improve only heat removal. If the clocks now hold and the queue stops growing, that supports temperature as a cause of the original slowdown."
      },
      {
        label: "Swap to a smaller model and change the enclosure together",
        feedback: "A smaller model can finish frames faster even with the original cooling. Changing both the model and the enclosure leaves two explanations for any improvement."
      },
      {
        label: "Raise the camera rate so the queue fills up sooner",
        feedback: "A higher frame rate can build a queue even on a cool device. That makes it harder to tell whether the original workload missed deadlines because the clocks fell."
      }
    ],
    example: "A florist suspects bouquets wilt on a warm delivery route. She sends the same flowers along the same route with improved cooling. Switching to hardier flowers on the same trial would leave her unsure what helped."
  },
  {
    prompt: "Which result supports shipping the fix?",
    options: [
      {
        label: "In-enclosure sustained frame-age and power targets pass at expected ambient temperatures",
        feedback: "Run long enough for the enclosed station to warm up and reach the conditions operators will see. Check frame ages against the deadline alongside the measured power budget throughout that run."
      },
      {
        label: "One higher clock reading taken just after the fix",
        feedback: "A high clock at one instant says little about time in the queue or the next twenty minutes. An early reading could look good even on the original station that later missed deadlines."
      },
      {
        label: "A lower average temperature measured on an open bench",
        feedback: "Removing the enclosure changes airflow and heat buildup. A cool bench result gives little evidence that frames will stay fresh once the device returns to its installed location."
      }
    ],
    example: "A caterer tests an insulated serving cart loaded and closed for a full summer delivery route. A cool reading with the lid open in the kitchen would say little about the food’s temperature at the last stop."
  }
]);

nvidiaCase('systems','jetson',2,['thor'],'Budget an offline inspection station',
  'A mobile Jetson Thor station must inspect labels for four hours without a network. In this exercise its usable battery holds 240 Wh. Camera, display and other electronics draw 15 W continuously. The two measured compute profiles average 40 W and 55 W. Both meet the frame deadline on a cold bench.', [
  {
    prompt: "Which profile fits the four-hour energy envelope?",
    options: [
      {
        label: "40 W compute",
        feedback: "A 240 Wh battery lasting four hours allows 60 W on average for the entire station. The 40 W compute profile brings the total to 55 W, using 220 Wh and leaving 20 Wh."
      },
      {
        label: "55 W compute",
        feedback: "This profile brings total draw to 70 W once the 15 W peripherals are included. Four hours would require 280 Wh, so the battery falls 40 Wh short before any reserve."
      },
      {
        label: "Either profile",
        feedback: "Both profiles pass the cold frame test, but they use different amounts of energy. After the peripherals take 15 W, only 45 W on average is available for compute over four hours."
      }
    ],
    example: "A walking group carries 24 litres for four days, including 1.5 litres each day for cooking. A drinking allowance of 4 litres a day uses 22 litres in total. Raising it to 5.5 litres would require 28."
  },
  {
    prompt: "The product team reserves ten percent of usable energy. What changes?",
    options: [
      {
        label: "Even the lower profile misses by 4 Wh",
        feedback: "The reserve sets aside 24 Wh, leaving 216 Wh for four hours. That permits 54 W total or 39 W for compute after peripherals, one watt below the lower profile."
      },
      {
        label: "The lower profile still has 20 Wh spare",
        feedback: "The original 20 Wh margin is smaller than the new 24 Wh reserve. Using that profile until the shift ends would consume 4 Wh of the energy the team promised to keep."
      },
      {
        label: "The reserve reduces compute usage automatically",
        feedback: "Setting a reserve changes the amount available for the mission. Unless the workload or hardware draw changes, the station still uses 55 W and reaches the reserve before four hours."
      }
    ],
    example: "A field team has 240 litres and expects to use 220. Once it seals a 24-litre emergency drum, it has only 216 litres for the trip and must trim consumption by four litres."
  },
  {
    prompt: "How should you qualify a revised profile?",
    options: [
      {
        label: "Measure sustained station power and frame freshness through a representative shift",
        feedback: "Measure draw at the whole station over a representative shift and compare accumulated Wh with the usable budget. Check capture-to-result age during the same run so a profile that saves power by falling behind is caught."
      },
      {
        label: "Add up power-mode labels and treat them as station draw",
        feedback: "A power-mode label describes a configuration. The battery also powers the camera and display, and actual draw varies with work, so those labels cannot establish the shift’s energy use."
      },
      {
        label: "Send delayed frames to a cloud service when load spikes",
        feedback: "Remote inference would add a dependency unavailable on this shift. A test that succeeds by sending difficult frames away leaves offline energy use and local frame deadlines unresolved."
      }
    ],
    example: "A sailing club trials a new water ration through a full afternoon regatta. It measures how much everyone actually uses and whether crews can finish their duties, since leftover water alone would make an inadequate ration look successful."
  }
]);

nvidiaCase('ai','dynamo',0,['dynamo'],'Follow a token through Dynamo',
  'A handbook assistant running on a GPU cluster has a long prompt and a short answer. Prefill processes the prompt and builds attention keys and values, called the KV cache. Decode uses that state while generating successive tokens. NVIDIA Dynamo can assign the stages to separate workers and move their state with NIXL.', [
  {
    prompt: "The prompt doubles while the answer stays short. Which stage gets more input work?",
    options: [
      {
        label: "Prefill",
        feedback: "Prefill reads the additional uncached tokens and builds the attention state for the longer prompt. Even a one-word reply must account for the new material before the model can choose that word."
      },
      {
        label: "Only final text formatting",
        feedback: "Formatting acts on the text the model has produced. A short final answer can look identical in both runs while the model spends longer reading the second prompt."
      },
      {
        label: "Only the network transfer of the answer",
        feedback: "The short answer contains about the same amount of text to send back. The added work occurs earlier, when the model processes the extra input and builds its context."
      }
    ],
    example: "An archivist answers a yes-or-no question about a deed. Doubling the pages she must read can double her reading assignment even though her spoken answer is still one word."
  },
  {
    prompt: "What must the decode worker receive or reconstruct after prefill?",
    options: [
      {
        label: "Attention state for the processed prefix",
        feedback: "The decode worker needs the keys and values that represent the processed prompt, or it must recompute them from the input. Those values let the next token depend on what the user actually asked."
      },
      {
        label: "Only the prompt length and time",
        feedback: "Two different questions can have the same length and take the same time to process. Those two measurements cannot tell the decode worker which question its answer should address."
      },
      {
        label: "A fresh copy of the model weights",
        feedback: "Compatible model weights supply general learned behavior, and a serving worker may already have them loaded. They contain no record of this user’s prompt, so copying them cannot supply the missing context."
      }
    ],
    example: "A relay commentator takes over halfway through a match. Knowing the rules helps, but she also needs the score and the events so far to explain the next point correctly."
  },
  {
    prompt: "First-token delay improved but text now streams slowly. What do you measure?",
    options: [
      {
        label: "Time between output tokens and decode queueing",
        feedback: "Measure gaps between successive tokens and the time decode work waits to run. A long gap with little time spent computing points toward scheduling or contention after generation has started."
      },
      {
        label: "Time to first token again",
        feedback: "Time to first token stops the clock as soon as the first text appears. A request can pass that target and then pause for a long time between every later word."
      },
      {
        label: "The model’s parameter count",
        feedback: "The parameter count stays the same across a fast request and a slow one. It gives no timing evidence about whether this request waited for a free decode slot."
      }
    ],
    example: "A storyteller starts speaking promptly but takes long pauses between sentences. Timing when the first word arrives misses the problem. A listener who times the pauses can describe exactly where the story stalls."
  }
]);

nvidiaCase('ai','dynamo',1,['mmroute','epd'],'Route a repeated visual prompt',
  'A multimodal catalog assistant repeatedly receives a product photo and a shared question prefix. Dynamo can reuse image embeddings or attention KV blocks. An embedding saves the vision encoder’s work. Compatible KV blocks save prefill for a token prefix. A busy cache-owning worker can still finish later than an idle worker.', [
  {
    prompt: "A new photo arrives with exactly the same text. Which cache key is safe for multimodal prefix reuse?",
    options: [
      {
        label: "Include media identity plus model and preprocessing versions",
        feedback: "Reuse requires the same text prefix, visual input and compatible model processing. Include a stable image identity and the relevant versions so a changed photo or crop cannot select state from an earlier product."
      },
      {
        label: "Use the token IDs of the text prefix",
        feedback: "Two product photos can accompany the identical words “What colour is this?” Reusing the old visual context on a text match alone can produce the previous product’s colour."
      },
      {
        label: "Use the image size and file format",
        feedback: "Two different labels can both be 800 by 600 pixel JPEGs. Dimensions and format describe how the images are stored and give no assurance that they depict the same item."
      }
    ],
    example: "A tailor reuses a customer’s shirt pattern only after checking who was measured, which design was used and whether the measurements are current. Two customers asking for the same style can need very different cuts."
  },
  {
    prompt: "A warm worker waits 90 ms then needs 10 ms of prefill. A cold worker waits 5 ms then needs 60 ms. Other costs match. Where should this request go?",
    options: [
      {
        label: "Cold worker",
        feedback: "Add the delay before work starts to the work that remains. The cold worker is ready to decode at 5 + 60 = 65 ms, which puts it 35 ms ahead of the warm worker."
      },
      {
        label: "Warm worker",
        feedback: "A cache hit saves 50 ms of processing, but the warm worker’s queue adds 85 ms compared with the cold one. Paying 85 ms to save 50 ms makes the request finish prefill later."
      },
      {
        label: "Either worker",
        feedback: "Equal decode times add the same interval to both routes. They preserve the 35 ms lead earned by the cold worker before decoding begins."
      }
    ],
    example: "A seamstress who already has your pattern can sew in ten minutes, but has a ninety-minute queue. Another can start in five and takes sixty to make and sew the pattern. Your shirt is ready 35 minutes sooner with the second."
  },
  {
    prompt: "New questions reuse the same image but change the first text tokens. Which reuse can still help independently?",
    options: [
      {
        label: "A matching vision embedding",
        feedback: "If the image, encoder and preprocessing still match, the stored embedding still represents the photo. The new question can use that representation while building fresh attention state for its changed text."
      },
      {
        label: "All KV blocks for the old question",
        feedback: "KV blocks encode the tokens in context. A change early in the text can alter everything after it, so only a genuinely matching prefix could remain reusable."
      },
      {
        label: "The entire previous answer",
        feedback: "The picture could support both “What colour is the mug?” and “How many mugs are there?” Returning the first answer skips the reasoning needed for the second question."
      }
    ],
    example: "A surveyor measures a room once. A decorator can reuse those measurements to price flooring and later curtains, but the curtain estimate needs a different calculation."
  }
]);

nvidiaCase('ai','dynamo',2,['epd','dynamo'],'Decide whether to split inference',
  'Your team considers separate vision encoding, prefill and decode pools. This can isolate contention and allows different pool sizes, but intermediate state must travel between workers. In this exercise a split eliminates 80 ms of queueing and adds a 600 MB state transfer. Assume decimal units, no overlap and no other changes.', [
  {
    prompt: "At an effective 10 GB/s, what happens to the critical path?",
    options: [
      {
        label: "It gets 20 ms shorter",
        feedback: "At 10 GB/s, moving 0.6 GB takes 0.06 seconds, or 60 ms. Since this transfer follows the other work in the exercise, it uses 60 of the 80 ms saved in the queue."
      },
      {
        label: "It gets 80 ms shorter",
        feedback: "Removing the queue does save 80 ms locally. The downstream worker still waits for all 600 MB of state, so only 20 ms of that saving reaches the user."
      },
      {
        label: "It gets 60 ms longer",
        feedback: "Sixty milliseconds is the new transfer time. Comparing the two end-to-end paths also removes the original 80 ms delay, leaving the split path ahead."
      }
    ],
    example: "A baker moves decorating to a second room, avoiding an eight-minute wait for a bench. Walking the tray there takes six minutes, so the cake goes out two minutes earlier."
  },
  {
    prompt: "At what effective bandwidth does this transfer just break even?",
    options: [
      {
        label: "7.5 GB/s",
        feedback: "To break even, all 0.6 GB must arrive in exactly 0.08 seconds. Dividing the payload by that time gives 7.5 GB/s. Any lower effective rate stretches the transfer beyond the queue time saved."
      },
      {
        label: "0.75 GB/s",
        feedback: "At 0.75 GB/s the transfer takes 0.8 seconds, ten times the 80 ms allowance. The split would make the request 720 ms slower under these assumptions."
      },
      {
        label: "12.5 GB/s",
        feedback: "The reciprocal of 0.08 seconds counts 12.5 transfers per second. Each transfer carries only 0.6 GB, so 12.5 GB/s is faster than the rate needed to break even."
      }
    ],
    example: "A tile crew can save eight minutes by using a spare cutting station. Moving 60 tiles must take at most those eight minutes, so the carrier has to move at least 7.5 tiles per minute on average."
  },
  {
    prompt: "Traffic shifts from image-heavy short answers to text-heavy long answers. Which evidence supports retaining the split?",
    options: [
      {
        label: "Replay both mixes and compare first-token delay, token gaps and cost at the target load",
        feedback: "Fewer images give the encoder less work while longer answers keep decode workers busy for longer. Replay both mixes with and without the split to see which layout meets the wait and cost targets."
      },
      {
        label: "Keep the split permanently, since the first replayed workload showed an improvement",
        feedback: "The first result applies to the tested image-heavy traffic. The saved encoder wait may shrink when most new requests have little visual work, while transfer and coordination still cost time."
      },
      {
        label: "Decide on encoder pool utilization alone, since it is the new stage being added",
        feedback: "Encoder utilization shows how busy one stage is. Users can still wait on a long decode queue while the encoder looks comfortably under budget."
      }
    ],
    example: "A restaurant adds a salad station when most guests order salads. When winter orders shift to slow-cooked stews, the owner times whole meals and checks staffing cost on both menus before keeping that station."
  }
]);

nvidiaCase('ai','physical',0,['models'],'Read a Jetson benchmark',
  'You are choosing between Jetson AGX Orin and Jetson AGX Thor for a camera-based label reader. NVIDIA’s headline Qwen2.5-VL-7B chart compares FP4 plus speculative decoding on Thor with W4A16 on Orin. Quantization represents model values with fewer bits. A benchmark result belongs to its hardware, software and workload together.', [
  {
    prompt: "Which conclusion can you draw directly from that comparison?",
    options: [
      {
        label: "It compares the two tested configurations",
        feedback: "Thor and Orin were tested with different numerical formats and decoding setups. Their measured rates compare those complete combinations and can guide which combinations are worth testing on your labels."
      },
      {
        label: "It isolates how much of the gain the new chip gives",
        feedback: "A speed difference could come from the chip, lower precision, speculative decoding, or interactions among them. To estimate the chip’s contribution you would need comparable software settings and the same inputs."
      },
      {
        label: "It predicts reading accuracy on your factory labels",
        feedback: "Token generation speed does not reveal whether the emitted characters match a label. A fast configuration could consistently misread an unfamiliar font."
      }
    ],
    example: "A runner switches both shoes and running surface and finishes earlier. The time establishes a result for that combination. A second run changing only the shoes would tell her more about their contribution."
  },
  {
    prompt: "How should you test whether reduced precision is acceptable?",
    options: [
      {
        label: "Score a held-out set including faint and ambiguous labels",
        feedback: "Run the original and reduced-precision models on the same unseen labels with known transcriptions. Compare their errors on faint print and ambiguous characters, where a small numerical change could flip an answer."
      },
      {
        label: "Compare only output token rates",
        feedback: "A faster model can repeatedly read an 8 as a 3. Counting how many characters it produces per second leaves that error invisible without a reference transcription."
      },
      {
        label: "Use model weight size as the quality metric",
        feedback: "Fewer bytes can make a model easier to deploy. Two models of the same size can make different mistakes, so storage savings alone cannot settle a quality decision."
      }
    ],
    example: "A print shop tries cheaper ink for shelf tags. It asks readers to transcribe fresh samples from a known list, including faded tags where a 6 resembles an 8, and counts the mistakes before changing inks."
  },
  {
    prompt: "Your station serves one camera. What should you report alongside output tokens per second?",
    options: [
      {
        label: "Capture-to-answer latency at the deployed input size and concurrency",
        feedback: "Time one real camera frame from capture until its answer is available, using the deployed image size. That interval includes visual processing and any waiting before the first and last output tokens."
      },
      {
        label: "Peak total throughput measured across eight simultaneous sessions",
        feedback: "Eight sessions can produce more tokens in total while each individual session takes longer. That aggregate cannot establish how long your one-camera operator waits."
      },
      {
        label: "The longest context length that the model supports",
        feedback: "Maximum context length tells you how much input the model can accept. A model that accepts a large image can still take too long to read the single image arriving at the station."
      }
    ],
    example: "A café can report 80 drinks per hour with eight orders in progress. A commuter with one order needs to know how long passes between ordering and receiving her cup."
  }
]);

nvidiaCase('ai','physical',1,['models','draft'],'Make speculative decoding earn its keep',
  'A Jetson Thor vision-language assistant describes exhibits. A draft component proposes continuations, and the target model verifies them. Accepted drafts can amortize a target pass across several emitted tokens. Drafting, verification and extra state also consume resources. You can replay the same visits with speculation enabled or disabled.', [
  {
    prompt: "Short exhibit descriptions improve but unfamiliar names slow down. What should you inspect?",
    options: [
      {
        label: "Accepted draft tokens per verification step and actual token latency by input type",
        feedback: "For each input type, check how many proposed tokens survive verification and time the tokens actually delivered. If unfamiliar names yield few accepted tokens, the extra drafting work has fewer saved target passes to pay for it."
      },
      {
        label: "The total number of tokens that the drafter proposed during the whole visit",
        feedback: "A drafter can make many proposals precisely where it performs poorly. Without the accepted count and time per verification step, a high proposal count can make a slow case look productive."
      },
      {
        label: "The camera frame rate and image resolution for each of the exhibit visits",
        feedback: "Camera settings help diagnose slow image processing. Here the change occurs while generating particular words, so inspect the generation steps for those words before attributing the pause to the camera."
      }
    ],
    example: "A museum editor lets an assistant draft captions. Common phrases pass in batches, but unfamiliar surnames need repeated corrections. The editor times finished captions and counts words accepted per review to find where the help pays off."
  },
  {
    prompt: "The drafter proposes 120 tokens and 72 are accepted. What does 60 percent mean?",
    options: [
      {
        label: "The fraction of proposed draft tokens accepted",
        feedback: "Of 120 proposed tokens, 72 survived target verification and 48 did not. This fraction describes how much of the proposed text was usable under the verifier’s rule."
      },
      {
        label: "A 60 percent reduction in generation latency",
        feedback: "The denominator counts proposed tokens, so it has no units of time. Measure the same prompts with drafting enabled and disabled to include the time spent producing and checking rejected proposals."
      },
      {
        label: "The fraction of exhibit descriptions that are correct",
        feedback: "The verifier enforces the target model’s generation rule. The target and drafter can agree on the same wrong name, so factual accuracy still needs a reference about the exhibit."
      }
    ],
    example: "A proofreader accepts 72 of 120 suggested edits. That tells the copy chief how often suggestions were used. Checking the article against the interview recording is still necessary to judge its factual accuracy."
  },
  {
    prompt: "The station now serves concurrent visitors. What would justify disabling speculation?",
    options: [
      {
        label: "A matched replay shows worse tail latency and lower throughput at the required concurrency",
        feedback: "Replay the same visits at the required concurrency and compare completions and the waits experienced by the slowest visitors. A repeated loss on both measures shows that saved target passes no longer cover the extra resource use."
      },
      {
        label: "The acceptance rate on the replayed visits is below 100 percent",
        feedback: "Even partial acceptance can save a target pass when several proposed tokens are approved together. The point at which it stops paying depends on both the accepted tokens per step and the cost of that step."
      },
      {
        label: "One visitor’s replay showed a slightly slower first token than before",
        feedback: "One visitor’s first token measures one moment in one request. It can be slower while the remaining answer streams faster, and gives little evidence about competing visitors during a busy period."
      }
    ],
    example: "An extra prep cook speeds up quiet afternoons but takes scarce counter space at lunch. The chef compares two matched lunch rushes, counting finished plates and timing the longest waits before deciding how to staff them."
  }
]);

nvidiaCase('ai','physical',2,['models','epd'],'Defend the edge-to-rack boundary',
  'Design a shelf-label assistant using Jetson for local vision and a Vera Rubin service for optional explanations. The store requires immediate offline label reading and permits only approved cropped images to leave the device. In this exercise the station sees 12 frames/s, uploads one crop for every 20 frames and encodes each crop in 200 kB.', [
  {
    prompt: "Where should the essential label-reading path run?",
    options: [
      {
        label: "On Jetson, with a local result before optional remote explanation",
        feedback: "A local reading can finish even if the link fails before the frame arrives. Send an approved crop for an optional explanation only after the station can give its essential result on its own."
      },
      {
        label: "In the rack, with raw frames buffered locally during any outage",
        feedback: "Buffering keeps frames for later processing. A shopper standing at a shelf during the outage would still leave without the immediate reading the store promised."
      },
      {
        label: "In the rack whenever the last connectivity probe passed",
        feedback: "A successful probe only describes an earlier instant. The link can drop while the rack processes the request, leaving the essential answer stranded remotely."
      }
    ],
    example: "A rural market posts a price book at the stall so a seller can quote the customer during a road closure. A head-office specialist can explain a price later without holding up the sale."
  },
  {
    prompt: "What steady uplink payload rate does the proposed sampling need?",
    options: [
      {
        label: "0.96 Mb/s",
        feedback: "Twelve frames each second divided by 20 gives 0.6 crops per second. At 200 kB per crop that is 120 kB/s, or 0.96 Mb/s in decimal units before network overhead."
      },
      {
        label: "19.2 Mb/s",
        feedback: "Multiplying 12 by 200 kB and converting to bits gives 19.2 Mb/s. That would be the right payload rate if every frame generated an upload, twenty times this station’s sampling rate."
      },
      {
        label: "0.12 Mb/s",
        feedback: "The numerical value 0.12 describes megabytes per second. Uplink rates are stated here in megabits per second, so multiply the byte rate by eight before comparing it with the link."
      }
    ],
    example: "A park ranger sends one sample bag for every 20 trees counted. At 12 trees per minute, a 200-gram bag averages 120 grams of freight per minute. Budgeting a bag for every tree overstates the load twentyfold."
  },
  {
    prompt: "Which acceptance test best defends the split?",
    options: [
      {
        label: "Cut the link during a labeled replay, time local results, and inspect what is queued for upload",
        feedback: "Disconnect during a labeled run and compare the local readings and their times against the reference and deadline. Inspect queued items and what is actually sent on reconnection to verify that only approved crops leave."
      },
      {
        label: "Benchmark the rack service on text prompts at the expected peak load",
        feedback: "A rack can answer text quickly even if the edge returns nothing when disconnected. This test also omits the images, so it cannot show which regions of a frame were sent."
      },
      {
        label: "Measure average label accuracy across a week with connectivity always on",
        feedback: "A week of connected accuracy tests the system only while remote help is available. An aggregate accuracy score also hides late replies and says nothing about whether uploads obey the crop rule."
      }
    ],
    example: "A village office promises to issue permits during a road closure and send only approved summaries to headquarters. A rehearsal holds the courier, times and checks the permits, then opens the outgoing pouch to see which papers would leave."
  }
]);

// Deep-dive cases. Hardware figures checked November 2026 and may be revised by NVIDIA.
TRACKS.systems.topics.push(['rubin2','Vera Rubin · Deep dive'],['jetson2','Jetson edge · Deep dive']);
TRACKS.ai.topics.push(['dynamo2','Dynamo · Deep dive'],['physical2','Jetson models · Deep dive']);

nvidiaCase('systems','rubin2',2,['nvl72','rack'],'Budget the rack',
  'Use these figures, checked November 2026: a Vera Rubin NVL72 has 72 GPUs, 288 GB of HBM4 per GPU and 3 TB/s of NVLink bandwidth per GPU. Each compute tray has eight 800 Gb/s ConnectX-9 NIC ASICs and one 800 Gb/s BlueField-4. Use decimal units and ignore overhead.', [
  {
    prompt: "What is the fewest GPUs whose HBM4 can hold 6 TB of model state?",
    options: [
      {
        label: "21",
        feedback: "With decimal units, 6 TB is 6,000 GB. Dividing by 288 gives about 20.83, so 21 whole GPUs provide 6,048 GB. This is a capacity minimum under the exercise’s ideal packing assumption."
      },
      {
        label: "20",
        feedback: "Twenty GPUs supply 5,760 GB, leaving 240 GB of the state without space. A fraction of a GPU in the division means another whole device is needed."
      },
      {
        label: "72",
        feedback: "A full rack has enough capacity, but the question asks for the smallest group. By the twenty-first GPU the group already has 48 GB more than the stated model state."
      }
    ],
    example: "A mill has 6,000 kg of grain to store in bins that hold 288 kg each. Twenty bins leave 240 kg on the floor, so even a partly filled twenty-first bin is essential."
  },
  {
    prompt: "What is the rack’s aggregate NVLink bandwidth under these figures?",
    options: [
      {
        label: "216 TB/s",
        feedback: "The stated figure is per GPU. Summing 3 TB/s across 72 GPUs gives a rack aggregate of 216 TB/s. A single exchange can use only the paths and devices that participate in it."
      },
      {
        label: "12 TB/s",
        feedback: "Four GPUs at 3 TB/s add to 12 TB/s for one tray. Stopping there leaves the GPUs on the other 17 trays out of the total."
      },
      {
        label: "54 TB/s",
        feedback: "Eighteen times 3 gives 54 TB/s, but 18 counts trays. Each contains four GPUs contributing to the stated aggregate."
      }
    ],
    example: "A coach depot has 18 coaches with four boarding doors each. If each door boards three people per minute, all doors together can board 216 per minute. A queue at one door still moves at three."
  },
  {
    prompt: "How does a tray’s ConnectX-9 total compare with BlueField-4?",
    options: [
      {
        label: "6.4 Tb/s against 0.8 Tb/s",
        feedback: "Each of the eight ConnectX interfaces contributes 0.8 Tb/s, adding to 6.4 Tb/s on the east-west path. The separate BlueField path is rated at 0.8 Tb/s in the exercise."
      },
      {
        label: "0.8 Tb/s against 6.4 Tb/s",
        feedback: "The 6.4 figure comes from adding eight interfaces. Assigning it to the single BlueField reverses which hardware group has the eightfold aggregate."
      },
      {
        label: "6.4 TB/s against 0.8 TB/s",
        feedback: "An 800 Gb/s rating is 0.8 terabits per second, or 0.1 terabytes per second. Keeping the numerical totals and changing the unit to bytes overstates each capacity eightfold."
      }
    ],
    example: "A dairy sends eight carts of eight bottles each to shops and one eight-bottle cart to the farm stand. That is 64 bottles and eight bottles per trip. Calling those numbers crates of eight would overstate both loads eightfold."
  }
]);

nvidiaCase('systems','jetson2',2,['thor'],'Power cap or heat',
  'Use the Thor power guide figures for an AGX Thor developer kit: over-current throttling at 100 W average on the GPU rail, and software thermal throttling at 109 °C. A pipeline slows while the GPU rail averages 105 W at 70 °C. T5000 mode 120 W allows 10 GPU TPCs at 1386 MHz. Mode 90 W allows 6 at 1530 MHz.', [
  {
    prompt: "Which throttle does this reading point to?",
    options: [
      {
        label: "Power or over-current",
        feedback: "The GPU rail averages 105 W against a 100 W average limit, making an over-current event plausible. The 70 °C reading lies below the stated thermal threshold, so check the power event history first."
      },
      {
        label: "Thermal throttling",
        feedback: "The stated thermal trip is 109 °C and the observed temperature is 70 °C. A falling clock alone cannot distinguish heat from a power limit, and the rail measurement already points to the latter."
      },
      {
        label: "Neither is possible",
        feedback: "Thermal and electrical limits operate independently. A device can be cool and still reduce its clocks when its GPU rail exceeds the average power limit."
      }
    ],
    example: "A delivery lift stops accepting crates at its weight limit even on a cool day. Seeing a load above the posted weight gives the operator a reason to check the overload indicator before investigating heat."
  },
  {
    prompt: "What evidence confirms it?",
    options: [
      {
        label: "Over-current event counters and clock traces",
        feedback: "Compare the over-current event counter before and during the slowdown, with the clock trace on the same timeline. A counter increase when clocks fall is stronger evidence than a historical nonzero count."
      },
      {
        label: "The selected power mode read at startup",
        feedback: "The mode lists the device’s allowed resources and limits. It can stay unchanged on both a good run and a throttled run, so its startup value cannot identify what happened later."
      },
      {
        label: "A single temperature reading after idling",
        feedback: "The device can cool after work stops. An idle temperature gives you neither the earlier clock behavior nor a record that the electrical protection tripped."
      }
    ],
    example: "A baker suspects a mixer’s overload clutch slipped in thick dough. She marks the clutch-trip counter before the batch and checks whether it advances when the paddle slows. Yesterday’s counter total would not identify today’s event."
  },
  {
    prompt: "By TPCs × clock, a rough capability indicator, which mode offers more GPU?",
    options: [
      {
        label: "120 W: 13,860 against 9,180",
        feedback: "Multiplying active processing clusters by their clock cap gives 10 × 1,386 = 13,860 at 120 W and 6 × 1,530 = 9,180 at 90 W. Sustained clocks and how much parallel work the model can use still need measurement."
      },
      {
        label: "90 W: its clock is higher",
        feedback: "Each of the six clusters can clock faster in this mode, but the other mode has ten clusters. The higher per-cluster ceiling does not make up for four missing clusters in this estimate."
      },
      {
        label: "They are equal in GPU terms",
        feedback: "Equal capability by this rule would require equal products. The ratio 13,860 ÷ 9,180 is about 1.51, so the exercise’s indicator favors the 120 W mode."
      }
    ],
    example: "Ten looms weaving nine metres per hour produce 90 metres per hour together. Six quicker looms weaving twelve each produce 72. The larger group’s advantage depends on having enough yarn and work for all ten."
  }
]);

nvidiaCase('ai','dynamo2',2,['router','epd'],'Score the router',
  'Simplify the Dynamo router cost to: max(0, raw prefill − credit × overlap) + potential decode load. Lowest cost wins. Raw prefill is 10 blocks. Workers (overlap, decode load) are A (2, 10), B (5, 5) and C (8, 9). Real routers have more terms and settings change between releases.', [
  {
    prompt: "With credit 1, which worker wins?",
    options: [
      {
        label: "B, cost 10",
        feedback: "B has five prefill blocks left after full credit, then adds five units of decode load for 10. A totals 18 and C totals 11, so B has the smallest combined score."
      },
      {
        label: "C, cost 11",
        feedback: "C’s extra three matching blocks save three more units of prefill than B’s. Its decode load is four units higher, leaving it one unit more expensive overall."
      },
      {
        label: "A, cost 18",
        feedback: "A must still process eight prefill blocks and carries ten units of decode load. Its score of 18 represents more projected work than either alternative, which makes it the least attractive here."
      }
    ],
    example: "One baker has five minutes of prep left and five minutes of orders ahead. Another has just two minutes of prep left but nine minutes of orders ahead. The first can finish in ten minutes, one minute sooner."
  },
  {
    prompt: "With credit 0.5, which worker wins?",
    options: [
      {
        label: "B, cost 12.5",
        feedback: "B earns 2.5 units of credit on five shared blocks. Add its five decode units to the remaining 7.5 prefill units and it scores 12.5, below C’s 15 and A’s 19."
      },
      {
        label: "C, cost 15",
        feedback: "C’s eight matching blocks earn four units at half credit. That leaves six units of prefill plus nine of decode, so even the worker with the most overlap loses to B."
      },
      {
        label: "A, cost 10",
        feedback: "Ten is A’s decode load alone. Its two matching blocks earn only one unit of credit, leaving nine more units of prefill that belong in its score."
      }
    ],
    example: "A tailor has ten minutes of prep to do, and each reusable pattern piece saves half a minute. Five matching pieces and a five-minute queue give a 12.5-minute finish. Eight pieces with a nine-minute queue take 15 minutes."
  },
  {
    prompt: "Splitting stages saves 80 ms of queueing but adds a 600 MB transfer at 20 Gb/s. What is the net effect?",
    options: [
      {
        label: "160 ms slower",
        feedback: "The rate is 20 gigabits per second, or 2.5 gigabytes per second. Moving 0.6 GB takes 240 ms, which exceeds the 80 ms of queueing removed by 160 ms."
      },
      {
        label: "50 ms faster",
        feedback: "At 20 gigabytes per second the transfer would take 30 ms and save 50 ms overall. The link is rated in bits here, so that calculation makes it eight times faster than specified."
      },
      {
        label: "240 ms slower",
        feedback: "The transfer itself adds 240 ms. The old path also had 80 ms of waiting that the new one removes, so only the remaining 160 ms is extra elapsed time."
      }
    ],
    example: "Moving a weekly delivery to a different depot saves eight minutes in line but adds a 24-minute drive. The delivery arrives sixteen minutes later because both changes affect its arrival time."
  }
]);

nvidiaCase('ai','physical2',2,['draft','bench'],'Count accepted tokens',
  'In an exercise, a drafter proposes 120 tokens over 40 verification steps and 72 are accepted. Each step also yields one target token and costs 1.25 normal steps. Separately, NVIDIA lists Qwen2.5-VL-7B on AGX Thor at 45 tokens/s alone and 252 tokens/s total at concurrency 8.', [
  {
    prompt: "How many tokens does each speculative step yield on average?",
    options: [
      {
        label: "2.8",
        feedback: "Count all emitted tokens over the 40 steps. The verifier keeps 72 proposed tokens and emits 40 target tokens, giving 112 ÷ 40 = 2.8 tokens per step on average."
      },
      {
        label: "1.8",
        feedback: "Dividing 72 accepted draft tokens by 40 gives 1.8. That counts only the accepted proposals and leaves out the one target token that each verification step also contributes."
      },
      {
        label: "3.0",
        feedback: "Three is the number proposed per step, since 120 ÷ 40 = 3. Some proposals are rejected, so use the count actually emitted, including the verifier’s own tokens."
      }
    ],
    example: "Over 40 shifts a master potter makes one cup per shift and approves 72 apprentice cups for sale. The stall gains 112 saleable cups, an average of 2.8 per shift."
  },
  {
    prompt: "What speedup over normal decoding follows?",
    options: [
      {
        label: "2.24×",
        feedback: "Each speculative step produces 2.8 tokens in the time normally needed for 1.25 ordinary steps. At one token per ordinary step, the output rate rises by 2.8 ÷ 1.25 = 2.24 times."
      },
      {
        label: "2.80×",
        feedback: "This counts the extra tokens per step as if both steps took the same time. Paying an additional quarter-step of time each round reduces the speedup below 2.8 times."
      },
      {
        label: "1.25×",
        feedback: "The 1.25 factor says that each speculative step takes longer. To find speedup, compare tokens produced per unit of elapsed time across the two methods."
      }
    ],
    example: "A workshop used to box one vase per minute. With a helper it packs 14 vases in 6.25 minutes. Even though each packing round takes longer, the team ships 2.24 vases per minute."
  },
  {
    prompt: "At concurrency 8, what is the average rate per stream, assuming even sharing?",
    options: [
      {
        label: "31.5 tokens/s",
        feedback: "The benchmark’s 252 tokens/s covers all eight streams. Under even sharing each gets 252 ÷ 8 = 31.5 tokens/s, so total output rises while an individual stream receives fewer tokens per second than it did alone."
      },
      {
        label: "252 tokens/s",
        feedback: "If every stream received 252 tokens/s, the eight together would emit 2,016 tokens/s. That exceeds the measured total by a factor of eight."
      },
      {
        label: "360 tokens/s",
        feedback: "Eight times the solo rate gives 360 tokens/s, an idealized total if concurrent requests each maintained 45. The measured total is 252, and a per-stream figure must also divide that total by eight."
      }
    ],
    example: "A dining hall serves 252 portions per hour across eight equally busy tables, averaging 31.5 per table. A table served alone got 45 portions per hour, so a busier hall can serve more overall while each table receives less."
  }
]);
