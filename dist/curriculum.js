// Each mission has a briefing and three decisions. Each option is paired with its consequence.
// The first option is the keyed answer in source. The game shuffles the display order per attempt.
const TRACKS = {
  systems: {name:'Systems Design', description:'Build systems that scale, stay reliable, and recover from failure.', topics:[
    ['latency','Request flow & latency'],['balancing','Load balancing'],['caching','Caching'],['consistency','Data & consistency'],['queues','Queues & retries'],['reliability','Reliability under failure']
  ]},
  ai: {name:'AI Engineering', description:'Design, evaluate, and operate AI applications in production.', topics:[
    ['baseline','Models & baselines'],['prompt','Prompts & structured outputs'],['retrieval','Embeddings & retrieval'],['eval','Evaluation'],['inference','Inference cost & latency'],['monitor','Production monitoring']
  ]}
};
const MODES = ['Foundations','Engineering practice','Interview challenge'];
const MISSIONS = {};
function mission(track, topic, mode, title, brief, decisions) {
  const id = [track, topic, mode].join('-');
  const questions = decisions.map((decision, index) => ({
    ...decision,
    id: id + '-q' + (index + 1)
  }));
  MISSIONS[id] = {id, track, topic, mode, title, brief, questions};
}

mission('systems','latency',0,'Trace the slow request','A request travels from a client to an API and then to a database. Sequential waits add together. Your ticket shows 20 ms of network time, 10 ms in the API and 170 ms waiting for a query.', [
  {
    prompt: "Where should you investigate first?",
    options: [
      {
        label: "The database query",
        feedback: "The query keeps this request waiting for 170 of its 200 ms. Cutting that wait in half would save 85 ms, so the query trace is the best place to look for time you can recover."
      },
      {
        label: "API computation",
        feedback: "Even eliminating all 10 ms of API computation leaves a 190 ms response. Inspecting the code may pay off later, but it gives you little leverage on this trace."
      },
      {
        label: "Client rendering",
        feedback: "Rendering starts after the response reaches the client. Faster drawing could help a user see the page sooner while leaving all 200 ms in this measurement untouched."
      }
    ],
    example: "A tailor spends 2 minutes measuring, 1 minute marking and 17 minutes hemming a skirt. Halving the hemming time saves more than eliminating the marking step."
  },
  {
    prompt: "What is the end-to-end time here?",
    options: [
      {
        label: "200 ms",
        feedback: "Each stage starts after the preceding one finishes. The clock reaches 20 ms after transit, 30 ms after the API work and 200 ms after the query."
      },
      {
        label: "170 ms",
        feedback: "The 170 ms starts after the first 30 ms have already elapsed. Taking the longest interval would fit stages that all started together."
      },
      {
        label: "About 67 ms",
        feedback: "Dividing by three gives the average duration of one stage. The caller waits through all three stages to receive one response."
      }
    ],
    example: "A passenger walks 5 minutes to a stop, waits 10, then rides 20. The trip takes 35 minutes even though none of its stages takes that long."
  },
  {
    prompt: "The query now takes 70 ms. What should the trace show?",
    options: [
      {
        label: "100 ms",
        feedback: "Keep the 30 ms spent outside the database and substitute 70 ms for the old query time. That puts the response at 100 ms, exactly 100 ms faster than before."
      },
      {
        label: "70 ms",
        feedback: "The new query trace covers only one stage. The client is still waiting during the 20 ms network trip and the 10 ms of API work."
      },
      {
        label: "130 ms",
        feedback: "Subtracting 70 from the original 200 treats the new duration as the time saved. The saving is the difference between the old and new durations, 170 − 70."
      }
    ],
    example: "A bakery cuts a loaf’s baking time from 50 to 35 minutes. With 10 minutes of fixed prep, the new total is 45 minutes and the saving is 15."
  }
]);
mission('systems','latency',1,'Find the checkout bottleneck','Checkout starts two independent reads, inventory (90 ms) and pricing (60 ms), then charges the card (40 ms). Today all three run in sequence. Ignore scheduling overhead.', [
  {
    prompt: "Which change shortens the critical path safely?",
    options: [
      {
        label: "Run the two reads concurrently",
        feedback: "Inventory and pricing each have what they need to start immediately. Overlapping them removes the 60 ms spent waiting for pricing after inventory, while checkout still waits for both before charging."
      },
      {
        label: "Charge while the price is still being read",
        feedback: "Until pricing replies, checkout cannot know how much to charge. A guessed amount could create an incorrect payment that has to be reversed."
      },
      {
        label: "Send each read twice and use the first reply",
        feedback: "A second copy can help when one replica is unusually slow. Here even the fastest copy of the second read starts late if checkout still runs the reads in sequence."
      }
    ],
    example: "Two cooks can chop onions and grate cheese at the same time. They can assemble the dish once both ingredients reach the counter."
  },
  {
    prompt: "What latency follows from the new schedule?",
    options: [
      {
        label: "130 ms",
        feedback: "Pricing finishes at 60 ms and inventory at 90 ms, so both inputs are ready at 90. The charge then runs for 40 ms and finishes at 130."
      },
      {
        label: "190 ms",
        feedback: "Adding 90, 60 and 40 counts the first 60 ms twice on the wall clock. During that interval both reads are already making progress."
      },
      {
        label: "90 ms",
        feedback: "At 90 ms checkout has just learned that the item is available at the quoted price. The requested outcome includes the 40 ms needed to charge the card."
      }
    ],
    example: "A florist spends 9 minutes arranging flowers while an assistant spends 6 writing a card. The 4 minutes to wrap them together bring collection time to 13 minutes."
  },
  {
    prompt: "Pricing slows to 120 ms. Which step now gates the charge?",
    options: [
      {
        label: "Pricing",
        feedback: "Pricing finishes 30 ms after inventory, so speeding up inventory alone would leave the charge start at 120 ms. Including the charge, the new finish time is 160 ms."
      },
      {
        label: "Inventory",
        feedback: "Inventory used to finish last. Once its result arrives at 90 ms, checkout still needs another 30 ms for the price."
      },
      {
        label: "Neither read",
        feedback: "Parallel reads eliminate the wait between their start times. Checkout still needs both results, so the last one to arrive controls when charging can begin."
      }
    ],
    example: "A train has its crew aboard at 8:10 but its last carriage arrives at 8:15. Getting the crew there five minutes earlier leaves the departure time unchanged."
  }
]);
mission('systems','latency',2,'Size the live scoreboard','An interviewer wants a live scoreboard. The initial target is 4,000 reads per second at peak and a 50 ms mean response time, queueing included. A percentile target will govern the experience during finals.', [
  {
    prompt: "What should you clarify before promising a fast scoreboard?",
    options: [
      {
        label: "The target percentile, latency budget and load window",
        feedback: "Specify a deadline, the fraction of reads that must meet it and the peak interval over which they are measured. You can then reproduce finals traffic and count how often fans actually wait too long."
      },
      {
        label: "The mean latency target averaged over a whole day",
        feedback: "Fast reads from quiet hours can pull the daily mean below the goal even if fans see delays throughout finals. A mean also leaves the size of the slowest waits unknown."
      },
      {
        label: "The fastest response the service has ever produced",
        feedback: "A single fast reply shows the service can be quick when conditions suit it. It gives no evidence about how frequently it meets a deadline under peak traffic."
      }
    ],
    example: "A stadium promises to seat 99 in every 100 fans within ten minutes during the pregame rush. An usher can time that promise during the rush and count the misses."
  },
  {
    prompt: "At steady peak, how many reads are in flight on average?",
    options: [
      {
        label: "200",
        feedback: "At a stable 4,000 arrivals per second, each read spends an average of 0.05 seconds in the system. Multiplying gives 200 reads present on average, including those waiting in queues."
      },
      {
        label: "80,000",
        feedback: "Dividing by a duration would predict fewer reads in flight when each read takes longer. Holding the arrival rate fixed, longer stays increase the number present."
      },
      {
        label: "20",
        feedback: "Twenty would correspond to a 5 ms stay at this rate. Fifty milliseconds is one twentieth of a second, during which 200 reads arrive on average."
      }
    ],
    example: "A museum admits 30 people per minute and each stays 10 minutes on average. Once traffic settles, about 300 visitors are inside at a time."
  },
  {
    prompt: "The mean passes but p99 misses. What evidence do you request?",
    options: [
      {
        label: "Traces of the slowest requests under peak load",
        feedback: "Compare the peak requests that missed the target with fast ones from the same window. Time spent waiting for a connection or one slow dependency can explain the p99 even when most reads are quick."
      },
      {
        label: "Traces of a random request sample taken off-peak",
        feedback: "A quiet sample may contain no slow examples and little of the contention fans experience. It gives you no reliable way to locate the wait that appears during finals."
      },
      {
        label: "A longer averaging window for the latency dashboard",
        feedback: "A longer averaging window mixes more quick responses with the slow ones. It still cannot show which step delayed an individual request."
      }
    ],
    example: "To learn why the last few runners wait so long for finish medals, watch their handoffs at the crowded finish. Timing a practice lap with an empty chute misses the delay."
  }
]);
mission('systems','balancing',0,'Route the next request','A load balancer chooses a backend for each request. Three identical healthy servers handle stateless reads. Round robin cycles through the healthy pool in order.', [
  {
    prompt: "After A, B, C, where does round robin send the next read?",
    options: [
      {
        label: "Server A",
        feedback: "With three healthy servers of equal weight, the rotation advances one place per assignment. After C, the next place in that cycle is A even if other requests are still running."
      },
      {
        label: "Server C again, since it answered most recently",
        feedback: "Reply order can differ from assignment order. The fact that C just answered gives it no extra turn in a fixed rotation."
      },
      {
        label: "Whichever server has the fewest open connections",
        feedback: "Fewest connections would require counting live connections before each assignment. A fixed rotation can send work to A even when B is less busy."
      }
    ],
    example: "Three guides take tour groups in turns. After Amina, Ben and Chipo each get a group, Amina gets the fourth even if Ben finished first."
  },
  {
    prompt: "B fails readiness checks. What should happen?",
    options: [
      {
        label: "Remove B from rotation",
        feedback: "Remove B from the set eligible for new work. A and C can keep serving while readiness checks determine when B can safely rejoin."
      },
      {
        label: "Keep B in rotation and let clients retry elsewhere",
        feedback: "Every third initial assignment would still go to the unhealthy server. Even when a retry succeeds, the customer pays for an extra attempt and the healthy servers still handle the request."
      },
      {
        label: "Stop all reads until B passes its checks again",
        feedback: "Taking A and C out would turn a one-server failure into complete unavailability. The stated health checks give you a reason to remove B alone."
      }
    ],
    example: "A swimming pool closes the ticket window with a jammed drawer. Visitors can still pay at the other two windows without lining up at the broken one first."
  },
  {
    prompt: "Why can the next request go to a different server?",
    options: [
      {
        label: "No request depends on backend-local session state",
        feedback: "A stateless read carries enough context for any healthy server to handle it, or the server can retrieve that context from shared storage. Moving between servers therefore preserves what the request needs."
      },
      {
        label: "Round robin copies session memory between servers",
        feedback: "Choosing a destination does not move a previous server’s memory. If the next request needed a session stored only on A, a turn at B would lose that context."
      },
      {
        label: "The balancer caches each server’s session data",
        feedback: "The balancer in this scenario selects a backend. It has no application session store from which the next backend could recover a customer’s previous work."
      }
    ],
    example: "A numbered coat-check ticket identifies a hook that any attendant can reach. A customer can collect a coat from someone other than the attendant who took it."
  }
]);
mission('systems','balancing',1,'Drain a busy worker','An image service renders jobs lasting from 1 to 40 seconds. Each active connection represents one render of comparable resource intensity. One worker needs a rolling upgrade.', [
  {
    prompt: "Which routing signal best reflects current work?",
    options: [
      {
        label: "Active connection count",
        feedback: "Each open connection stands for one unfinished render drawing comparable resources. Counting them gives a picture of the work currently occupying each worker even when past jobs had very different durations."
      },
      {
        label: "Requests assigned since the worker started",
        feedback: "A worker with 1,000 completed jobs may now be idle. A newer worker with four assigned jobs may still be running all four, so lifetime totals can send work to the busier one."
      },
      {
        label: "Strict round robin across all of the workers",
        feedback: "Round robin can give two workers the same number of jobs while one draws several 40-second renders and the other finishes short ones. Its next assignment ignores that difference."
      }
    ],
    example: "Two pottery kilns each fired ten batches yesterday. For the next load, the potter checks how many trays each kiln is firing right now."
  },
  {
    prompt: "How should the upgrade start?",
    options: [
      {
        label: "Stop assigning new renders to that worker",
        feedback: "Stop new assignments first so the set of unfinished jobs can shrink. Keep the worker and its connections alive long enough to deliver the results already promised."
      },
      {
        label: "Restart it now and let clients resubmit",
        feedback: "A restart can throw away nearly 40 seconds of work on a render just about to finish. Clients then repeat that work on workers that are also handling new arrivals."
      },
      {
        label: "Fail its health check and cut open sockets",
        feedback: "Removing readiness can be part of draining, but cutting open sockets immediately prevents clients from receiving completed renders. Redirect new connections while preserving the active ones."
      }
    ],
    example: "A cashier going on break closes the lane to new shoppers and finishes ringing up the shopper already at the till."
  },
  {
    prompt: "When can it leave gracefully?",
    options: [
      {
        label: "After in-flight work ends, bounded by a drain deadline",
        feedback: "Watch the count of active jobs and shut down once it reaches zero. A deadline covers a stuck job, with a defined point to cancel or retry unfinished work."
      },
      {
        label: "As soon as it is removed from the balancer’s pool",
        feedback: "Removing a worker from the rotation prevents the next assignment. A render that began a moment earlier can still hold an open connection for almost 40 seconds."
      },
      {
        label: "After a fixed 1-second pause once routing stops",
        feedback: "A one-second pause works only for jobs with no more than a second left. It can interrupt an otherwise healthy render on nearly every upgrade."
      }
    ],
    example: "A ferry terminal stops admitting cars to a departing ferry and waits for the vehicles already on the ramp to board. The gate closing alone does not mean the ramp is clear."
  }
]);
mission('systems','balancing',2,'Keep the ticket desk open','Ticket sales peak at 900 requests per second. One instance sustains 200 requests per second within the latency target. The interviewer wants one instance to be able to fail.', [
  {
    prompt: "Which assumption needs confirmation for sizing?",
    options: [
      {
        label: "Whether the benchmark matches the peak request mix",
        feedback: "The estimate assumes each instance can serve 200 of the requests fans actually make every second while meeting the latency goal. A test dominated by cheap reads could hide the cost of hundreds of seat reservations."
      },
      {
        label: "Whether average daily traffic is below 900 per second",
        feedback: "A quiet morning changes the daily average without adding any capacity at kickoff. During a 900-request second, the surviving instances still need to handle all 900."
      },
      {
        label: "Whether each instance can reach 100 percent CPU",
        feedback: "A server can hit full CPU while queues grow and responses miss their deadlines. Count the peak-mix requests it finishes within the target to estimate usable capacity."
      }
    ],
    example: "A box office times clerks selling single tickets. If finals buyers mostly exchange group bookings, that rehearsal can overstate how many buyers a clerk can serve."
  },
  {
    prompt: "What is the minimum instance count under this model?",
    options: [
      {
        label: "6",
        feedback: "Five surviving instances are needed because four handle only 800 requests per second. Starting with six leaves five after a failure, giving 1,000 per second under the stated benchmark."
      },
      {
        label: "5",
        feedback: "Five cover the peak while all are healthy. Losing one leaves a 100-request-per-second shortfall at 900 per second, so the queue grows during the very failure you promised to tolerate."
      },
      {
        label: "4",
        feedback: "Four healthy instances can serve only 800 per second. With one down, the shortfall increases to 300 requests per second."
      }
    ],
    example: "If 90 pupils need a ride and each minibus seats 20, five must actually run. Scheduling six means one breakdown still leaves seats for everyone."
  },
  {
    prompt: "A shared database saturates during testing. What changes?",
    options: [
      {
        label: "Measure and size the whole request path again",
        feedback: "The 200-per-instance estimate assumed the rest of the path could keep up. Measure the database and checkout together at the peak mix to find the throughput that still meets the deadline."
      },
      {
        label: "Add app instances until total throughput recovers",
        feedback: "Extra app instances send more work to the same saturated database. They may simply move the queue into the database while throughput stays flat."
      },
      {
        label: "Raise each instance’s database connection limit",
        feedback: "More open connections let more queries wait or compete inside the database. Measure whether a specific connection limit is the constraint before treating more concurrency as capacity."
      }
    ],
    example: "A bakery adds four order takers but uses one full oven. Timing the oven shows how many orders it can finish, however many people take orders."
  }
]);
mission('systems','caching',0,'Warm the product cache','A cache keeps a nearby copy of data. In cache-aside, the application checks it first. On a miss, the application reads the database and fills the cache. The first request for a mug finds an empty cache.', [
  {
    prompt: "Where should the app fetch the mug now?",
    options: [
      {
        label: "The database",
        feedback: "On the first miss the application reads the mug from the database and copies it into the cache. That one database read makes the next request for the same mug cheaper."
      },
      {
        label: "The cache, retrying until the entry appears",
        feedback: "The empty entry will stay empty while this request keeps checking it. Plain cache-aside relies on an application read to fetch the record and fill the entry."
      },
      {
        label: "A neighbouring client’s locally stored copy",
        feedback: "A client may have an older description or a price shown only to that customer. Using it to fill a shared cache could spread the wrong value to later buyers."
      }
    ],
    example: "A café keeps today’s specials on a card at the counter. When the card is blank, a server asks the chef and writes down the answer for everyone else."
  },
  {
    prompt: "The next read arrives before expiry. What is this called?",
    options: [
      {
        label: "A cache hit",
        feedback: "The application finds a usable copy and can answer directly from the cache. For this read, the database sees no request at all."
      },
      {
        label: "A cache refill",
        feedback: "Refilling requires a miss followed by fetching and storing the record. The earlier customer did that work, which is precisely why this customer can read immediately."
      },
      {
        label: "A write-through",
        feedback: "Write-through describes what happens when someone changes a record. This customer asked to see an existing mug and triggered no change to the catalog."
      }
    ],
    example: "A librarian already has the requested opening hours on a current desk card. Reading the card aloud saves a walk to the noticeboard."
  },
  {
    prompt: "What happens after the cached mug expires?",
    options: [
      {
        label: "A later read misses and can refill it",
        feedback: "Expiry sets a limit on how long a cached copy can answer reads. The next customer to ask after expiry triggers a database lookup and starts a fresh cache lifetime."
      },
      {
        label: "The database record expires along with it",
        feedback: "The expiry belongs to the cached copy. Removing that copy frees it for replacement while leaving the database record available for the next refill."
      },
      {
        label: "The cache refreshes it with no further action",
        feedback: "A background refresher would need its own timer and read operation. With only cache-aside, an unpopular item can remain absent until someone asks for it again."
      }
    ],
    example: "A bakery discards yesterday’s counter copy of the price list. The master list stays in the office, ready for the next clerk who needs a fresh copy."
  }
]);
mission('systems','caching',1,'Keep the last item honest','A store tolerates descriptions being a minute old. Two shoppers may try to buy the final item at once. Checkout must never sell it twice.', [
  {
    prompt: "Which reads are suitable for a one-minute cache?",
    options: [
      {
        label: "Product descriptions",
        feedback: "The store explicitly accepts a description being a minute old. A cache can save repeated reads during that minute because serving the previous wording cannot allocate the last unit."
      },
      {
        label: "The final stock check before a sale",
        feedback: "One shopper can finish buying the item while the cache still shows one available. The next shopper would be promised stock that the store no longer has."
      },
      {
        label: "Payment authorization results",
        feedback: "An approval belongs to a particular payment, including its amount and customer. Reusing it to authorize a separate purchase could treat an unapproved charge as paid."
      }
    ],
    example: "An old menu can call a tart “house-made” for another minute after an edit. Promising the last tart to a diner requires checking whether someone has just taken it."
  },
  {
    prompt: "How should checkout reserve the last item?",
    options: [
      {
        label: "Conditionally decrement stock in one atomic write",
        feedback: "Have the database subtract one only if stock is still above zero, and confirm the sale only if a row changed. After the first buyer wins, the same condition fails for the second."
      },
      {
        label: "Read stock, then decrement it in a second statement",
        feedback: "Both shoppers can read a count of one before either decrement happens. Each has already decided to sell, so separating the check from the update loses the protection."
      },
      {
        label: "Check the cache first, then decrement without a condition",
        feedback: "The cache may still show one after the first sale. An unconditional second subtraction can take the real count from zero to minus one."
      }
    ],
    example: "A coat-check attendant hands out the single numbered claim tag when lending the last umbrella. The second person cannot receive that tag while the first holds it."
  },
  {
    prompt: "A description changes. How can readers see it sooner?",
    options: [
      {
        label: "Invalidate the shared cache entry after the write",
        feedback: "Commit the new description first, then discard the cached copy so the next miss can fetch the edit. A reader that fetched old text before the commit can still fill late, so the expiry remains useful."
      },
      {
        label: "Invalidate the entry first, then write the database",
        feedback: "Deleting first opens a gap in which a reader can miss, fetch the old database value and refill it. The subsequent write then leaves that old copy ready to serve."
      },
      {
        label: "Raise the TTL so the entry is rewritten less often",
        feedback: "A longer lifetime lets the previous wording survive longer after an edit. It saves refills at the cost of slower visibility for customers."
      }
    ],
    example: "A café edits its master menu before removing the counter copy. If a clerk returns later carrying a copy made before the edit, checking its date catches the stale replacement."
  }
]);
mission('systems','caching',2,'Budget for a cold cache','A catalog receives 10,000 reads per second. Its warm cache hits 95 percent of reads. The database safely serves 800 reads per second. A restart could empty the cache.', [
  {
    prompt: "What should you ask about the outage experience?",
    options: [
      {
        label: "Which catalog responses may be served stale or shed",
        feedback: "An empty cache can send all 10,000 reads per second toward a source sized for 800. Decide which responses can use an available older copy and which requests can be turned away during recovery."
      },
      {
        label: "Whether the warm hit rate can be pushed to 99 percent",
        feedback: "Pushing the warm hit rate to 99% would normally reduce database traffic to 100 reads per second. The moment after a cache wipe, none of those hits are available."
      },
      {
        label: "Whether the cache can be given more memory",
        feedback: "More space can help when entries are being evicted. Immediately after a restart that erases them, even a larger cache still needs to fetch its first copies."
      }
    ],
    example: "A festival loses its box of printed programs. Yesterday’s program can answer venue questions while a few staff verify late changes, but an outdated cancellation notice could send a crowd to the wrong stage."
  },
  {
    prompt: "How much database traffic is expected when warm?",
    options: [
      {
        label: "500 reads per second",
        feedback: "Out of each 100 reads, 95 end in the cache and five reach the database. At 10,000 reads per second that means 500 misses per second, leaving 300 of the database’s safe capacity."
      },
      {
        label: "9,500 reads per second",
        feedback: "The 9,500 are the requests the warm cache answers itself. Sending that many to the database would imply that only 5% of reads hit the cache."
      },
      {
        label: "50 reads per second",
        feedback: "Fifty misses out of 10,000 is a 0.5% miss rate. The catalog misses on one request in twenty, so the database receives ten times that estimate."
      }
    ],
    example: "A theatre hands out 1,000 programs and 95 in every 100 already contain a seating map. The desk needs 50 loose maps for the remaining patrons."
  },
  {
    prompt: "Which fallback respects database capacity?",
    options: [
      {
        label: "Cap database load, then serve allowed stale data or shed",
        feedback: "At most 800 of the 10,000 incoming reads per second can go to the database under this model. Serving suitable saved copies or turning excess traffic away gives successful reads time to rebuild the cache."
      },
      {
        label: "Send every miss to the database to warm the cache fast",
        feedback: "An empty cache would send up to 12.5 times the safe rate to the database. Overload can slow the very fills needed to turn future misses into hits."
      },
      {
        label: "Retry each failed miss at once until it is filled",
        feedback: "Immediate retries compete for the same 800 reads per second as useful fills. One disappointed customer can now generate several database attempts while others are still waiting."
      }
    ],
    example: "A ferry can take 80 passengers per trip after a bridge closes. Issuing 80 boarding passes and directing others to a later sailing keeps the crossing usable for those admitted."
  }
]);
mission('systems','consistency',0,'Protect a seat reservation','The seat map uses a primary database and an asynchronous replica. The replica may trail the primary. A seat reservation succeeds only if its state changes atomically from available to booked.', [
  {
    prompt: "Where should the final reservation decision happen?",
    options: [
      {
        label: "At the authoritative writer",
        feedback: "The writer can check that the seat is still open and book it in the same operation. Only a successful change there gives checkout grounds to confirm the reservation."
      },
      {
        label: "At the nearest read replica",
        feedback: "A nearby replica is useful for browsing the map, but it may still show the seat as open for a moment after a booking. It also has no authority to commit this reservation."
      },
      {
        label: "In a cache shared by all clients",
        feedback: "All customers can see the same shared map and still see an outdated seat. A read of that map never reserves the seat at the writer."
      }
    ],
    example: "An usher’s floor plan helps a patron choose a seat. Only when the box office removes that seat’s sole ticket from its rack can it promise the seat to the patron."
  },
  {
    prompt: "Why might the replica show a booked seat as open?",
    options: [
      {
        label: "Replication lag",
        feedback: "The primary can confirm a booking before the replica applies the corresponding update. During that interval, two legitimate reads from different places can show different seat states."
      },
      {
        label: "The booking was rolled back",
        feedback: "A rollback is one possible reason for a seat to be open, but the replica alone gives no evidence of one. Check the confirmed booking at the writer before promising the seat again."
      },
      {
        label: "The replica overruled the primary",
        feedback: "The replica receives and applies the primary’s changes. Seeing an older value on it cannot cancel a newer booking at the primary."
      }
    ],
    example: "A theatre clerk sells a seat just as the lobby attendant is carrying out a fresh seating chart. The printed chart can still show the seat open for the rest of the walk."
  },
  {
    prompt: "What prevents two successful bookings?",
    options: [
      {
        label: "One atomic check-and-update",
        feedback: "Make booking conditional on finding the seat open at the instant the database changes it. One buyer changes the state, and the other receives a failed reservation rather than a second confirmation."
      },
      {
        label: "A fresh read just before writing",
        feedback: "Even a perfectly current read leaves a gap before the write. Both buyers can see “available” in that gap, then each proceed as though the seat belonged to them."
      },
      {
        label: "Reading from every replica first",
        feedback: "All replicas could agree the seat is open at noon. Their agreement does nothing to settle which of two bookings submitted a moment later is allowed to change that state."
      }
    ],
    example: "Two patrons can both point to an empty reserved chair. Handing its one paper ticket to the first patron settles the claim in a way that looking at the chair never could."
  }
]);
mission('systems','consistency',1,'Move credits safely','A wallet transfer changes two balances in one relational database. Both changes must commit together. Clients may submit the same transfer again after a timeout.', [
  {
    prompt: "How should the debit and credit be stored?",
    options: [
      {
        label: "In one database transaction",
        feedback: "Commit both balance changes together so a failure cannot leave a debit without its credit. Any rule about sufficient funds still needs to be checked when the balance is changed."
      },
      {
        label: "As two writes, with a retry for the second",
        feedback: "If the server stops between the debit and credit, other users can see balances that no longer add up. Retrying later leaves a period when those balances can affect real spending."
      },
      {
        label: "As two writes, repaired by a nightly job",
        feedback: "A nightly repair leaves a one-sided transfer visible for hours. A payment made or refused during that interval cannot be fixed simply by balancing the books at midnight."
      }
    ],
    example: "A club transfers a member between two leagues using one approved transfer slip. Until both entries are ready the old roster stands, so the member never appears to belong to neither league."
  },
  {
    prompt: "What protects against submitting the same transfer twice?",
    options: [
      {
        label: "A unique operation key stored in the same transaction",
        feedback: "Keep the same transfer identifier across retries and record it with the balance changes. If the first commit succeeded but its reply was lost, a repeat can return that outcome without moving more money."
      },
      {
        label: "A new random operation key generated on each retry",
        feedback: "A new identifier describes a new operation to the database. If the first transfer committed before the timeout, the new identifier can authorize a second debit and credit."
      },
      {
        label: "Checking for a similar recent transfer before writing",
        feedback: "Two simultaneous callers can both finish the similarity check before either writes anything. It can also reject a genuine second transfer that happens to have the same amount."
      }
    ],
    example: "A raffle clerk reprints a lost receipt using the number on its stub. Giving the reprint a fresh entry number would enter the same purchase into the draw twice."
  },
  {
    prompt: "A debit would overdraw the account. Where should you enforce the rule?",
    options: [
      {
        label: "Inside the atomic balance change",
        feedback: "Test the current balance and apply the debit as one database operation. With 100 credits, two simultaneous requests for 80 can then produce at most one successful debit."
      },
      {
        label: "In the client, before the transfer is sent",
        feedback: "A second device can spend the funds after the first device checks its screen. The first client can display an early warning, but the database still needs to decide whether the debit succeeds."
      },
      {
        label: "In a separate read ahead of the transaction",
        feedback: "The separate read might show 100 credits before another transaction spends 80. A later unconditional debit of 80 would violate the rule despite that earlier check."
      }
    ],
    example: "Two people see £100 of petty cash through the office window. The cashier counts the bills when handing out each £80 advance, so only one person can collect."
  }
]);
mission('systems','consistency',2,'Partition a message archive','A chat archive ingests 2,000 messages per second at 500 bytes each. Most reads open one conversation. A few public channels receive exceptional traffic.', [
  {
    prompt: "Which access pattern should drive the first partition design?",
    options: [
      {
        label: "Reading one conversation in time order",
        feedback: "Keep ordinary messages from the same conversation together and ordered by time. Opening a thread can then read one ordered range without gathering fragments from every partition."
      },
      {
        label: "Spreading each message across partitions evenly",
        feedback: "Scattering individual messages spreads writes evenly. Rebuilding one conversation would then require contacting many partitions and merging their replies for the common read."
      },
      {
        label: "Partitioning by the date a message arrived",
        feedback: "Partitioning only by date sends simultaneous writes to today’s partition. A long-running conversation would also be split across many date partitions when a reader opens it."
      }
    ],
    example: "A theatre archivist files rehearsal notes by production and date within each folder. Finding the story of one production then takes a single folder off the shelf."
  },
  {
    prompt: "How much raw message data arrives per day in decimal units?",
    options: [
      {
        label: "86.4 GB",
        feedback: "The input is 2,000 × 500 bytes, or one decimal megabyte each second. Over 86,400 seconds that is 86.4 GB of message bodies before indexes, replicas or metadata."
      },
      {
        label: "1 GB",
        feedback: "At one decimal megabyte per second the archive reaches 1 GB in only 1,000 seconds, less than 17 minutes. Extrapolate that rate over the remaining hours of the day."
      },
      {
        label: "864 TB",
        feedback: "The multiplication yields 86,400,000,000 bytes. Dividing by a billion gives gigabytes, while a terabyte contains a trillion bytes."
      }
    ],
    example: "A pump delivering one litre per second fills 1,000 litres in under 17 minutes. Running it for a full day collects 86,400 litres, so daily storage must account for the entire operating time."
  },
  {
    prompt: "One conversation overwhelms a partition. Which tradeoff is defensible?",
    options: [
      {
        label: "Split that conversation and merge ordered reads",
        feedback: "Spread writes for the exceptional channel over several partitions. Reading it now costs extra work because results from those partitions must be put back into one time order."
      },
      {
        label: "Add more read replicas for the busy partition",
        feedback: "Extra replicas can answer more readers. Every new message for the hot channel still goes through the same writing partition, so its arrival queue can keep growing."
      },
      {
        label: "Move all busy conversations to one large partition",
        feedback: "Placing all busy channels together adds their bursts to one another. One very busy event could then slow unrelated channels assigned to the same partition."
      }
    ],
    example: "A newspaper gives several reporters sections of one crowded hearing to transcribe. They keep up with the testimony, but an editor must merge the timestamped notes before publishing."
  }
]);
mission('systems','queues',0,'Send the receipt later','A checkout service puts a receipt job on a durable queue. A worker sends the email and acknowledges the job. An unacknowledged job may be delivered again.', [
  {
    prompt: "Why queue the receipt?",
    options: [
      {
        label: "Checkout can finish before the email is delivered",
        feedback: "Once the durable queue accepts the job, checkout can return while a worker handles the email separately. If the mail provider slows down, the customer can still finish paying."
      },
      {
        label: "It guarantees the receipt is sent exactly once",
        feedback: "If the provider accepts the email and the worker crashes before acknowledging the job, a new worker can send it again. A durable queue keeps the task available for retry."
      },
      {
        label: "It makes the email provider respond faster",
        feedback: "The mail provider takes the same time to accept an email. The customer sees faster checkout because that time has moved out of the checkout request."
      }
    ],
    example: "At a market, a potter takes payment and puts the order slip on a wrapping shelf. The next customer can pay while someone else wraps the first purchase."
  },
  {
    prompt: "When should the worker acknowledge a successful job?",
    options: [
      {
        label: "After recording successful processing",
        feedback: "An acknowledgement tells the queue it may stop protecting this job. Wait until the send succeeds and its outcome is recorded, so an earlier crash leaves unfinished work available for recovery."
      },
      {
        label: "As soon as the job has been received",
        feedback: "Receipt by a worker proves only that the job arrived. If the worker crashes after acknowledging but before sending, the queue has no reason to offer it again."
      },
      {
        label: "Just before calling the email provider",
        feedback: "A provider can still reject the call or be unreachable. An acknowledgement sent just beforehand would prevent the queue from recovering that failed send."
      }
    ],
    example: "At a laundry, staff cross an order off the collection board after packing the finished clothes. Crossing it off when someone picks up the work slip can leave an unpacked order invisible."
  },
  {
    prompt: "A worker sends mail then crashes before acknowledging. What can happen?",
    options: [
      {
        label: "The email is delivered twice",
        feedback: "The provider has already accepted the email, while the queue still sees an unfinished job. On redelivery, the next send can duplicate it unless the send itself can recognize the same operation."
      },
      {
        label: "The queue recalls the first email",
        feedback: "The queue controls whether a worker sees the job again. It has no mechanism to retrieve an email that the provider already accepted."
      },
      {
        label: "The job is lost without any retry",
        feedback: "The queue retained responsibility because the worker never acknowledged. A crash can lose the worker’s local memory while leaving the durable job eligible for another attempt."
      }
    ],
    example: "A florist delivers a bouquet but loses the signed delivery slip on the way back. A dispatcher relying only on the unsigned ledger might send the same bouquet again."
  }
]);
mission('systems','queues',1,'Tame the retry queue','A partner API sometimes returns transient errors. A malformed payload always fails. Your workers share a retry queue and the partner has a strict rate limit.', [
  {
    prompt: "How should transient requests be retried?",
    options: [
      {
        label: "Jittered exponential backoff within a retry budget",
        feedback: "Increase the delay after successive transient failures and vary it across workers so they return at different times. Limit total retries so recovering jobs leave some of the partner’s quota for fresh work."
      },
      {
        label: "Exponential backoff with identical delays everywhere",
        feedback: "After a shared outage, workers starting together will still wake together after identical one-, two- and four-second waits. Each synchronized wave can exceed the limit again."
      },
      {
        label: "Immediate retries until the partner accepts the call",
        feedback: "A temporary failure may clear with time, but an immediate loop spends quota while the partner is still struggling. It can make otherwise healthy requests start failing too."
      }
    ],
    example: "After a hall closes for cleaning, staff give waiting groups different return times and limit repeat admissions. Asking every group to return at noon recreates the crowd at the door."
  },
  {
    prompt: "Where should a persistently malformed job go?",
    options: [
      {
        label: "A dead-letter queue with the failure reason",
        feedback: "Move the job and its error details aside so other customers can make progress. Someone can correct the missing or malformed field before deliberately submitting it again."
      },
      {
        label: "The tail of the main queue, to retry later",
        feedback: "Time alone cannot supply a missing required field. Each trip around the main queue spends another attempt and delays work that could succeed."
      },
      {
        label: "The completed list, with a warning attached",
        feedback: "Marking the job complete would report that the requested work happened. A warning may explain the problem to an operator, but it leaves the customer’s request unfinished and easy to overlook."
      }
    ],
    example: "A passport clerk sets aside an unsigned application with a note naming the missing signature. Returning it unchanged to the processing pile repeatedly delays signed applications."
  },
  {
    prompt: "Which signal best reveals worsening delay for waiting customers?",
    options: [
      {
        label: "Age of the oldest pending job",
        feedback: "The oldest pending job measures a real customer’s wait before processing even starts. If that age keeps climbing, at least one customer’s deadline is getting closer even when workers appear fast."
      },
      {
        label: "Average processing time per job",
        feedback: "A worker may take one second on every job while two new jobs arrive each second. Processing stays quick even as customers spend longer waiting for a turn."
      },
      {
        label: "Total jobs completed since launch",
        feedback: "A completed-job counter rises as long as any work finishes. It rises even when arrivals outpace completions and people at the back wait longer each minute."
      }
    ],
    example: "A sandwich counter can finish a sandwich in a minute and report record sales, while the oldest ticket on the rail has been waiting half an hour."
  }
]);
mission('systems','queues',2,'Clear the upload backlog','An upload pipeline has 12,000 jobs waiting. New jobs arrive at 100 per second. Each worker processes 30 per second. Your interviewer requires clearing the backlog within 10 minutes.', [
  {
    prompt: "Which workload detail matters for this estimate?",
    options: [
      {
        label: "Whether arrivals continue during the drain",
        feedback: "Draining 12,000 old jobs in 600 seconds requires 20 spare completions per second. If 100 new jobs keep arriving each second, total capacity must reach 120 per second."
      },
      {
        label: "Whether the oldest job is over an hour old",
        feedback: "The oldest job’s age helps set urgency, but the sizing inputs here are the amount waiting, the drain deadline and ongoing arrivals. Identical backlogs can have very different oldest timestamps."
      },
      {
        label: "Whether the queue is stored on disk",
        feedback: "Disk storage can preserve waiting uploads during a restart. Given the stated processing rates, its presence alone changes neither the number of arrivals nor completions required per second."
      }
    ],
    example: "A storeroom must clear 120 crates in an hour while another 100 arrive. Planning for only the 120 already on the floor leaves the incoming 100 behind."
  },
  {
    prompt: "What minimum worker count meets the deadline at the stated rates?",
    options: [
      {
        label: "4",
        feedback: "Four workers complete 120 jobs per second. After the 100 new arrivals there are 20 spare completions each second, exactly 12,000 over the ten-minute window."
      },
      {
        label: "3",
        feedback: "Three workers complete 90 jobs per second. With 100 arriving, even the new work exceeds capacity by 10 per second before any old jobs can be cleared."
      },
      {
        label: "2",
        feedback: "Two workers complete 60 per second. With arrivals at 100, the 12,000 waiting jobs become 36,000 after ten minutes at those rates."
      }
    ],
    example: "Four volunteers each shelve 30 books a minute while 100 books a minute come back. Their spare 20 slots per minute clear the 200 books left from yesterday in ten minutes."
  },
  {
    prompt: "Downstream capacity is capped at 110 per second. What must change?",
    options: [
      {
        label: "Raise the cap or renegotiate the drain target",
        feedback: "The partner can finish at most 110 per second, only 10 more than the incoming rate. At that pace 12,000 jobs need 1,200 seconds, so the ten-minute promise needs more capacity or a different deadline."
      },
      {
        label: "Double the workers and keep the current cap",
        feedback: "Extra workers cannot turn the partner’s 110 completions per second into the 120 needed. They can spend more time waiting while the old queue drains at the same rate."
      },
      {
        label: "Retry capped calls at once to fill the quota",
        feedback: "Immediate retries give rejected work another turn at the same limit. Even if every permitted call succeeds, the available surplus stays at 10 per second."
      }
    ],
    example: "A chute accepts 11 parcels a minute and ten new parcels arrive each minute. Extra sorters can fill the chute continuously, but the pile beside it falls by only one parcel a minute."
  }
]);
mission('systems','reliability',0,'Give search a fallback','Product search fetches results and optional recommendations. A slow recommendation service is causing the entire page to time out. Basic search results remain available.', [
  {
    prompt: "What should the page display during the failure?",
    options: [
      {
        label: "Search results without recommendations",
        feedback: "The search results are already available and let customers find products. Dropping the optional recommendations allows checkout journeys to continue while that separate service recovers."
      },
      {
        label: "An error page until recommendations recover",
        feedback: "An error page turns a problem with suggestions into a failure for everyone trying to search. The service would throw away results it has already obtained."
      },
      {
        label: "A spinner until recommendations respond",
        feedback: "A spinner keeps the optional service on the path to seeing any products. If it stays slow, customers wait through the same timeout despite usable results being ready."
      }
    ],
    example: "A bookshop clerk can point a customer to the requested novel even when the colleague who suggests similar books is busy. Waiting for that colleague would delay a sale the clerk can already make."
  },
  {
    prompt: "How do you keep optional work from holding a request forever?",
    options: [
      {
        label: "A timeout within the request budget",
        feedback: "Limit the recommendation call to less than the time left before the page is due. Leave enough time after giving up to assemble and return the search results."
      },
      {
        label: "A timeout longer than the page deadline",
        feedback: "If the page deadline arrives first, the customer has already lost the result when the recommendation timeout finally fires. That timeout cannot rescue this search."
      },
      {
        label: "Two immediate retries with no time limit",
        feedback: "Limiting the number of retries does not limit how long any single attempt can wait. Two extra calls also make the slow service carry more work."
      }
    ],
    example: "A bus guide gives a café until 8:50 to confirm packed lunches for a 9:00 departure. Waiting until 9:05 would sacrifice the departure even though lunch was optional."
  },
  {
    prompt: "Which metric detects degradation even if pages still load?",
    options: [
      {
        label: "Recommendation fallback rate",
        feedback: "Count how often pages use the version without recommendations. That fraction reveals a missing feature even when every search still finishes quickly and returns a success response."
      },
      {
        label: "HTTP success rate of the page",
        feedback: "Both the complete and the reduced page can return HTTP success. A dashboard tracking only that status would report full health during a total recommendation outage."
      },
      {
        label: "Median latency of search results",
        feedback: "Median search latency measures the middle wait for results. The fallback can actually make this number look better while every customer loses recommendations."
      }
    ],
    example: "A caterer can deliver every lunch on time while quietly replacing desserts whenever the bakery falls behind. Counting substitutions reveals the problem that delivery times hide."
  }
]);
mission('systems','reliability',1,'Break the failure loop','A failing shipping quote service ties up checkout connections. Checkout can use a clearly marked estimated rate. A circuit breaker tracks failures and can temporarily refuse calls.', [
  {
    prompt: "What should an open circuit do?",
    options: [
      {
        label: "Fail fast and use the marked estimate",
        feedback: "An open breaker skips the shipping call and lets checkout use a clearly identified estimate immediately. This limits time spent holding connections and gives the shipping service room to recover."
      },
      {
        label: "Queue every call until it can be sent",
        feedback: "A queue of waiting checkouts still delays customers. Releasing all those calls on recovery can flood the service before it has regained enough capacity."
      },
      {
        label: "Forward calls with a longer timeout",
        feedback: "Longer timeouts leave each slow quote occupying a connection for longer. As more orders arrive, checkout can exhaust connections even though it could have used an estimate."
      }
    ],
    example: "A restaurant stops ringing a supplier whose line is down and marks tomorrow’s price as an estimate. Its staff can serve customers without taking turns waiting on hold."
  },
  {
    prompt: "How should recovery begin?",
    options: [
      {
        label: "Let a few probe calls through",
        feedback: "In the half-open state, allow a small number of real quote requests to test the service. Reopen on renewed failure or restore normal traffic after those probes demonstrate recovery."
      },
      {
        label: "Release all held traffic at once",
        feedback: "A recovering service may cope with a handful of calls but collapse under a surge. A flood also makes many customers pay for the experiment if recovery was only partial."
      },
      {
        label: "Close it after a fixed delay, untested",
        feedback: "A delay gives the dependency time to heal. Its expiry supplies no observation of whether a quote can actually complete now."
      }
    ],
    example: "After fixing a theatre’s balky ticket printer, a clerk prints two tickets and checks they feed properly before directing the whole interval queue to it."
  },
  {
    prompt: "How do you contain shipping slowness separately?",
    options: [
      {
        label: "A bounded connection pool just for shipping",
        feedback: "A dedicated pool puts a ceiling on the connections that slow shipping calls can occupy. Payments and inventory can still use their separately reserved capacity when shipping reaches its limit."
      },
      {
        label: "One large pool shared by every dependency",
        feedback: "A larger shared pool buys time, but enough slow quotes can eventually occupy every slot. Unrelated calls would then queue behind a dependency they never use."
      },
      {
        label: "A second retry on every shipping failure",
        feedback: "Another attempt draws on the same finite connections while shipping is already slow. It adds demand without reserving any room for checkout’s other dependencies."
      }
    ],
    example: "A hotel reserves two service lifts for luggage and one for meals. A long line of suitcases can fill both luggage lifts while meals continue to reach guests."
  }
]);
mission('systems','reliability',2,'Spend an error budget','A service has a 99.9 percent time-based availability objective over 30 days. It has used 35 minutes of downtime. A release has a credible risk of a ten-minute outage.', [
  {
    prompt: "What definition must you confirm first?",
    options: [
      {
        label: "What counts as unavailable in the window",
        feedback: "Agree which customer experience qualifies as unavailable and how the clock records it. A partial outage affecting one region could consume different amounts under different definitions."
      },
      {
        label: "How many releases happened in the window",
        feedback: "One release can cause a long outage while ten releases may cause none. Counting releases leaves the number of unavailable minutes unknown."
      },
      {
        label: "Which team owned the last 35 minutes",
        feedback: "Knowing who owns a repair helps coordinate the fix. Reassigning responsibility does not give customers back the 35 minutes already counted."
      }
    ],
    example: "A railway promising lift availability must decide whether a working lift at the far entrance counts when the main one fails. Without that definition two staff can time the same incident differently."
  },
  {
    prompt: "How much budget remains?",
    options: [
      {
        label: "8.2 minutes",
        feedback: "Thirty days contain 43,200 minutes. The allowed 0.1% is 43.2 minutes, and subtracting the 35 already used leaves 8.2 minutes for the rest of the window."
      },
      {
        label: "43.2 minutes",
        feedback: "The full 43.2 minutes would be available on a clean record. Spending another 43.2 after 35 have already elapsed would put total downtime at 78.2 minutes."
      },
      {
        label: "396.9 minutes",
        feedback: "A 99% target permits ten times as much downtime as 99.9%. Here the entire month’s allowance is just 43.2 minutes even before accounting for the incident."
      }
    ],
    example: "A rehearsal hall allows 43.2 minutes of interruption during a festival. After one 35-minute delay, a second ten-minute delay would overshoot the allowance by 1.8 minutes."
  },
  {
    prompt: "Which release approach fits that margin?",
    options: [
      {
        label: "A canary with stop and rollback thresholds",
        feedback: "Ten minutes of full outage exceeds the remaining allowance by 1.8 minutes. Try the release on a small group, measure availability there and set a rollback trigger early enough to act within the margin."
      },
      {
        label: "A full release at the quietest hour of night",
        feedback: "Fewer people may be awake at night, but each minute that meets this service’s definition of unavailable still counts. A ten-minute night outage would still exceed 8.2 minutes."
      },
      {
        label: "A new budget window starting at release time",
        feedback: "The agreed 30-day window includes the earlier outage. Moving the starting line would hide customer downtime and make the new figure incomparable to the promise."
      }
    ],
    example: "A touring production has eight minutes of spare rehearsal time. Testing a scene change with one crew and stopping at the first jam gives time to recover before putting the whole cast on hold."
  }
]);
mission('ai','baseline',0,'Build a first classifier','A help desk wants to label delivery tickets. A baseline is a simple system you can compare against. You have labeled examples and a rule that checks for the word “shipment.”', [
  {
    prompt: "What should you measure before trying a larger model?",
    options: [
      {
        label: "The rule’s results on labeled examples",
        feedback: "Count which labeled tickets the keyword rule catches, which delivery questions it misses, and which unrelated tickets it flags. Those errors tell you what a larger model would have to improve to earn its cost."
      },
      {
        label: "The larger model’s public benchmark rank",
        feedback: "A public ranking reflects the benchmark’s questions and scoring rules. A model can rank first there and still misread the phrases your customers use for lost parcels."
      },
      {
        label: "How confident the model’s answers sound",
        feedback: "An emphatic reply can accompany either label. Comparing the prediction with the ticket’s verified category lets you count how often the apparent certainty was deserved."
      }
    ],
    example: "A fruit packer considering a new sorter first hand-checks a crate from the old one. Finding eight bruised apples in the saleable pile gives the new sorter a specific fault to beat."
  },
  {
    prompt: "Which ticket exposes a weakness in the rule?",
    options: [
      {
        label: "“Where is my parcel?”",
        feedback: "A customer asking about a parcel needs delivery help, yet the message contains no “shipment.” The rule would send this ticket elsewhere even though a human can recognize the request."
      },
      {
        label: "“Track my shipment”",
        feedback: "This message contains the trigger word and really is about delivery. It checks that a known match works, while leaving the rule’s ability to catch other wording untested."
      },
      {
        label: "“Reset my password”",
        feedback: "A password reset belongs outside the delivery queue, and the word is absent. Leaving this ticket alone is exactly the expected result."
      }
    ],
    example: "A volunteer collects coats by looking for a tag that says “coat.” A donated parka tagged “winter jacket” stays in the wrong pile even though it would keep someone warm."
  },
  {
    prompt: "How do you compare a new classifier fairly?",
    options: [
      {
        label: "Score both on the same held-out tickets",
        feedback: "Give both systems the same unseen tickets and compare their predictions against the same labels. When one succeeds and the other fails, you can inspect what changed on that particular ticket."
      },
      {
        label: "Score each on a separate random sample",
        feedback: "Separate random samples can differ in difficulty even if both were drawn fairly. If one contains more ambiguous refunds, the score gap mixes case difficulty with classifier performance."
      },
      {
        label: "Score both on the tickets used for tuning",
        feedback: "The examples used to tune a classifier have already influenced its choices. Success there can reward remembering those examples and exaggerate how reliably it will handle tomorrow’s tickets."
      }
    ],
    example: "Two rowing crews take turns on the same stretch of water under similar conditions. Giving one a sheltered course and the other an exposed course makes their time difference harder to explain."
  }
]);
mission('ai','baseline',1,'Route the hard tickets','A cheap classifier is usually right on routine orders and often wrong on ambiguous refunds. A stronger model costs more. You have labeled validation tickets and can afford selective escalation.', [
  {
    prompt: "How should you choose an escalation threshold?",
    options: [
      {
        label: "Measure errors and cost at several thresholds",
        feedback: "Try each candidate cutoff on labeled tickets, recording which mistakes escalation fixes and how many second calls it buys. A cutoff that sends twice as many tickets onward may fix only one more refund."
      },
      {
        label: "Treat a 0.9 score as 90 percent accuracy",
        feedback: "A score of 0.9 is a prediction about accuracy. Count correct answers among similarly scored tickets first, since even high-scoring refunds can be misclassified."
      },
      {
        label: "Escalate long tickets without measuring",
        feedback: "A long message might describe a routine delivery in detail, while “Charged twice?” is short and ambiguous. Measure whether length actually identifies the costly mistakes before using it as a routing rule."
      }
    ],
    example: "A pottery studio weighs finished mugs and sends unusually light ones for inspection. Testing several cutoffs on mugs with known cracks shows how many defects each catches and how many sound mugs need a second look."
  },
  {
    prompt: "Refunds remain inaccurate despite high model confidence. What now?",
    options: [
      {
        label: "Evaluate a refund-specific routing rule",
        feedback: "Check whether recognizable refund requests benefit from a second opinion even when the first model sounds certain. Measure errors avoided and extra calls on labeled refunds before changing the routing rule."
      },
      {
        label: "Raise the global confidence threshold only",
        feedback: "Raising the cutoff sends more medium-confidence tickets onward. A refund scored above the new cutoff still slips through, while many correct routine tickets now cost more."
      },
      {
        label: "Accept it, since overall accuracy is high",
        feedback: "Routine orders can dominate the overall score. A system can improve that score while continuing to mishandle refunds that cost customers money."
      }
    ],
    example: "A tailor measures sleeves twice on lined jackets after finding repeated errors there. Rechecking every garment that looks awkward still misses the lined jackets that look perfectly ordinary."
  },
  {
    prompt: "Which cost belongs in the routing comparison?",
    options: [
      {
        label: "Both first-stage and escalated calls",
        feedback: "Charge every ticket for the first call, then add the stronger model’s fee for each escalation. For 100 tickets with ten escalations, the bill includes 100 first calls and ten second calls."
      },
      {
        label: "Only the stronger model’s calls",
        feedback: "This captures the extra cost of escalation, which helps when comparing two thresholds on the same first stage. Used as a total, it drops the first call on every ticket."
      },
      {
        label: "Whichever call produced the answer",
        feedback: "Choosing the final answer happens after the work is done. An escalated ticket has already used one small-model call when the stronger model starts its own."
      }
    ],
    example: "A jeweler charges for inspecting every watch. If ten watches go on to a specialist, their owners pay for both inspections even though only the specialist signs the final report."
  }
]);
mission('ai','baseline',2,'Defend the triage model','A support team handles 20,000 tickets per day. A small model costs $0.001 per ticket and a larger one costs $0.01. Escalated tickets use both. Ten percent currently escalate.', [
  {
    prompt: "Which requirement should guide the model decision?",
    options: [
      {
        label: "The tolerated miss rate for urgent tickets",
        feedback: "Find out how many truly urgent tickets may safely go unflagged. That sets a minimum urgent recall against which you can compare the cost and performance of each design."
      },
      {
        label: "The highest overall accuracy available",
        feedback: "If only one ticket in a hundred is urgent, calling them all routine gives 99% accuracy. The urgent queue would still receive none of the tickets it exists to handle."
      },
      {
        label: "The largest available parameter count",
        feedback: "A larger model can recognize subtler wording, yet still miss the particular urgent cases in this queue. Parameter count supplies no estimate of how many would miss their deadline."
      }
    ],
    example: "A roof inspector who passes every roof looks 99% accurate on a street with one leaking roof in a hundred. The owner of the leaking roof needs to know how often the inspection catches leaks."
  },
  {
    prompt: "What is the expected daily inference spend?",
    options: [
      {
        label: "$40",
        feedback: "The small model sees all 20,000 tickets, costing $20. Ten percent means 2,000 additional calls at $0.01 each, adding another $20 to the same day’s bill."
      },
      {
        label: "$20",
        feedback: "This pays for screening all 20,000 tickets once. The 2,000 tickets selected for escalation incur an additional $20 after that screening."
      },
      {
        label: "$220",
        feedback: "You would spend $220 if all 20,000 tickets went through both stages. Here the larger model handles only one in ten, so its daily share falls from $200 to $20."
      }
    ],
    example: "A co-op screens 1,000 eggs at one cent each and hand-checks 100 of them for ten cents each. Both steps cost $10, giving a $20 total even though only a tenth need a hand check."
  },
  {
    prompt: "How would you defend the two-stage design?",
    options: [
      {
        label: "Cost and urgent recall on representative cases",
        feedback: "Compare the full cascade with the alternatives on tickets resembling real traffic. Report the cost per day and how many genuinely urgent tickets reach the right queue, so a saving can be weighed against the misses it buys."
      },
      {
        label: "Overall accuracy on a balanced sample of tickets",
        feedback: "Balancing classes is useful for studying rare urgent tickets. An unweighted accuracy on that sample gives them a different share from live traffic and hides the fraction of urgent cases missed."
      },
      {
        label: "The share of tickets the small model handles",
        feedback: "A small model can handle nearly everything by escalating almost nothing. That routing share looks economical even if every unrecognized urgent ticket stays in the routine queue."
      }
    ],
    example: "A farm tests a cheaper frost patrol on ordinary nights and on nights with frost. The decision needs both the patrol bill and the number of frosts caught before the crop was damaged."
  }
]);
mission('ai','prompt',0,'Extract the order number','A model reads customer messages and returns an order number for software to consume. A schema specifies named fields, types and allowed values. Some messages contain no order number.', [
  {
    prompt: "Which output contract is easiest for code to use?",
    options: [
      {
        label: "An object whose order_id is a string or null",
        feedback: "A fixed field lets the consumer read order_id in the same place every time. A string preserves identifiers such as “0012,” and null gives the consumer an explicit reason to ask for the number."
      },
      {
        label: "A friendly sentence that contains the order number",
        feedback: "A person can pick the number out of a sentence, but a message might also mention a date or a second number. The consumer would need another extraction step before it could open the order."
      },
      {
        label: "JSON whose field names the model may choose",
        feedback: "JSON establishes a readable structure. If today’s order_id becomes tomorrow’s reference, code looking up the agreed field receives no usable value."
      }
    ],
    example: "A cloakroom uses a ticket with one marked space for the tag number and a “tag missing” box. Whether a patron has a tag or lost it, the attendant knows which procedure to follow."
  },
  {
    prompt: "The message says only “Please help.” What value should you request?",
    options: [
      {
        label: "Null",
        feedback: "“Please help” supplies no identifier to extract. Returning null keeps that fact visible, so the next step can request the number before touching an order."
      },
      {
        label: "The most likely order number",
        feedback: "A guessed number can be perfectly well formed and belong to someone else. The downstream service could open the wrong order and treat the guess as customer-supplied evidence."
      },
      {
        label: "An empty object with no order_id",
        feedback: "The consumer expects order_id on every record. Omitting the field makes an incomplete response look the same as a deliberate report that no identifier was present."
      }
    ],
    example: "A library reader requests a book but leaves off the title. Writing “title unknown” on the slip lets the librarian ask for it, while guessing a popular title could reserve someone else’s book."
  },
  {
    prompt: "A response is valid JSON. What still needs checking?",
    options: [
      {
        label: "Whether the input supports the ID",
        feedback: "A parser can confirm that order_id is a string. Check the message for that exact identifier and its role, since even a number copied correctly might be a phone number instead of an order number."
      },
      {
        label: "Nothing, if it matches the schema",
        feedback: "A schema can require a string of the right shape while accepting two different customers’ order numbers equally well. The original message supplies the evidence needed to distinguish them."
      },
      {
        label: "Whether it parses a second time",
        feedback: "A second parse will accept the same well-formed object as the first. It never compares the value with the customer’s words, so a transposed digit can pass both times."
      }
    ],
    example: "A delivery address with a street, house number and town fills every box on the envelope. Comparing it with the sender’s address slip catches “18 Oak Road” copied as “81 Oak Road.”"
  }
]);
mission('ai','prompt',1,'Stabilize the intake form','A maintenance intake model returns severity and a description. Downstream code accepts only low, medium or high. Some requests lack enough information to judge severity.', [
  {
    prompt: "Which interface change handles ambiguity explicitly?",
    options: [
      {
        label: "Add an agreed unknown value and update consumers",
        feedback: "An explicit unknown value lets the dispatcher ask for the missing detail before assigning severity. Updating every consumer matters because an older service might reject that new value or silently misroute it."
      },
      {
        label: "Default every unclear request to high severity",
        feedback: "Treating uncertainty as high severity may get a real emergency seen early, but it also puts every vague routine request into the same queue. Staff then have more work to sift before reaching confirmed urgent jobs."
      },
      {
        label: "Let the model return any severity word it likes",
        feedback: "A description can contain any wording, but the dispatch rule understands three severity values. A fourth spelling such as “pressing” could bypass every defined route."
      }
    ],
    example: "A community hall adds “size unknown” to its uniform order sheet and sends those slips for measurement. Guessing “large” for all blanks would leave several children with the wrong uniform."
  },
  {
    prompt: "What should happen if a model response fails validation?",
    options: [
      {
        label: "Try a bounded repair, else route to manual intake",
        feedback: "Give a repair attempt a specific validation failure to fix, then validate the result again. A set limit and a manual route keep one malformed report from consuming attempts indefinitely or entering dispatch unfinished."
      },
      {
        label: "Store the raw output and fix it up downstream",
        feedback: "Keeping the raw response for diagnosis can help. Making it an accepted intake record forces every later consumer to guess how to handle an unexpected severity or missing description."
      },
      {
        label: "Resend the same request until one reply validates",
        feedback: "A retry can recover from an occasional formatting error. A genuinely ambiguous request can fail repeatedly or eventually produce a plausible guess, so unlimited retries buy neither reliable data nor bounded cost."
      }
    ],
    example: "A theatre box office returns a booking slip once for a missing seat row. If it comes back incomplete, an attendant checks it with the customer before issuing tickets."
  },
  {
    prompt: "How do you test a revised prompt?",
    options: [
      {
        label: "Fixed examples including missing and conflicting details",
        feedback: "Run both prompt versions against a fixed set with agreed expected behavior, including a form whose two descriptions disagree. You can then identify exactly which instructions help on hard cases or break previously correct ones."
      },
      {
        label: "A few fresh forms chosen after seeing the new output",
        feedback: "Choosing forms after seeing the outputs lets striking successes shape the test. A revision can look better simply because its awkward cases never make the shortlist."
      },
      {
        label: "New examples and a new model in the same run",
        feedback: "If the prompt, model and examples all change, a score difference has several possible causes. Keeping the other conditions fixed shows what the new wording contributes."
      }
    ],
    example: "A baker tests a revised kneading instruction with the same flour and oven, including one deliberately sticky dough. Changing the flour and oven too would leave the cause of a better loaf unresolved."
  }
]);
mission('ai','prompt',2,'Design a claims extractor','A claims system processes 12,000 forms daily. Five percent need human review after automated schema and evidence checks. A reviewer handles 30 forms per hour.', [
  {
    prompt: "Which question defines safe automation?",
    options: [
      {
        label: "Which fields need verified evidence before acceptance",
        feedback: "Decide which accepted fields could cause a bad decision if copied incorrectly and what source detail verifies each one. A missing receipt total can then trigger review even when the rest of the record is complete."
      },
      {
        label: "Which model returns the best-formatted claim records",
        feedback: "A well-formatted amount is easy for the claims system to use, including when it is the wrong amount. Check the value against the supporting form before deciding which records can proceed automatically."
      },
      {
        label: "Whether the schema check passes on most forms",
        feedback: "A high schema pass rate counts records with the expected shape. It can stay high if an extractor repeatedly copies a subtotal into the total field, which is precisely the sort of error evidence checks should catch."
      }
    ],
    example: "A treasurer reimburses a purchase only when the amount on the request matches the itemized receipt. Neat handwriting and a filled-in amount box do little for a request that claims the receipt’s subtotal twice."
  },
  {
    prompt: "How much reviewer time is required per day?",
    options: [
      {
        label: "20 reviewer-hours",
        feedback: "Five of every hundred forms go to reviewers, so 12,000 forms produce 600 reviews. At 30 per person-hour, clearing them takes 20 person-hours, which several reviewers can share."
      },
      {
        label: "2 reviewer-hours",
        feedback: "Two hours at the stated pace covers just 60 forms. That is half a percent of incoming forms, a tenth of the actual review queue."
      },
      {
        label: "400 reviewer-hours",
        feedback: "This divides all 12,000 forms by the reviewer’s speed. The automated checks already clear 95% of them, leaving only the other 5% for human time."
      }
    ],
    example: "A cooperative hand-grades one crate in twenty from a delivery of 1,200 crates. At ten crates an hour, the 60 selected crates require six hours of work."
  },
  {
    prompt: "Review capacity halves. Which change is defensible?",
    options: [
      {
        label: "Measure which failures a better extractor fixes first",
        feedback: "Inspect why forms are escalated and test a revised extractor against verified field values for those failures. Only the categories it can now handle reliably should leave the review queue."
      },
      {
        label: "Auto-accept half of the failed forms at random",
        feedback: "Random acceptance would make the queue shorter without distinguishing an unreadable amount from a harmless layout issue. A form that failed an essential evidence check would have an even chance of being passed."
      },
      {
        label: "Relax the checks until the review queue fits",
        feedback: "Looser checks change which errors are counted as failures. A smaller queue could therefore mean more incorrect claims are being accepted even if extraction quality never changes."
      }
    ],
    example: "A tailor short of fitting time finds that many returns come from a stretched measuring tape. Replacing the tape and checking the next fittings gives a reason to skip some rechecks. Passing alternate garments offers no such evidence."
  }
]);
mission('ai','retrieval',0,'Find the right handbook page','A handbook assistant retrieves passages before composing an answer. An embedding represents text as numbers so related meanings can be compared. The question uses “vacation” while the policy says “annual leave.”', [
  {
    prompt: "Which search can match these different phrases by meaning?",
    options: [
      {
        label: "Vector similarity search",
        feedback: "Embeddings let the search compare how phrases are used, so “vacation” can lead to a passage about “annual leave” even without a shared phrase. Read the passage to check that the match is about this employer’s policy."
      },
      {
        label: "Exact keyword matching",
        feedback: "An exact search is useful for a distinctive policy code or a phrase copied verbatim. Here a search for “vacation” misses the relevant clause if the handbook uses only “annual leave.”"
      },
      {
        label: "Recency-ordered search",
        feedback: "Sorting by date puts the newest revision first, even if it concerns parking permits. Recency can help select the current leave policy once you have found relevant policies."
      }
    ],
    example: "A bookseller asked for stories about “moving to a new country” recommends a memoir shelved under “migration.” A shelf check for those exact words on a spine would pass it by."
  },
  {
    prompt: "What should you send with the question to the answer model?",
    options: [
      {
        label: "The retrieved policy text",
        feedback: "Send the passage itself so the answer model can read the conditions, numbers and exceptions. With the text available, you can also compare its final answer against the actual policy."
      },
      {
        label: "The passage’s embedding vector",
        feedback: "The embedding helped retrieve a candidate by meaning. A list of coordinates supplied as prompt text does not give the answer model the handbook’s actual sentences and exceptions."
      },
      {
        label: "The similarity score alone",
        feedback: "A score reports the strength of a match. Two pages can both match “annual leave” closely while giving different allowances for temporary and permanent staff."
      }
    ],
    example: "A museum guide asked who donated a painting needs the catalogue entry. Knowing that an archivist found a highly relevant card gives the guide no donor’s name to quote."
  },
  {
    prompt: "The retrieved page gives no leave duration. What response fits?",
    options: [
      {
        label: "State that the evidence omits it",
        feedback: "The retrieved text can establish that annual leave exists without establishing its duration. Say which fact is missing and look for the relevant entitlement clause before quoting a number."
      },
      {
        label: "Give a typical industry allowance",
        feedback: "A typical allowance can be a reasonable starting point for general research. Stating it as this employer’s policy could lead a worker to book leave they do not have."
      },
      {
        label: "Infer 20 days from a high score",
        feedback: "The score reflects how closely a passage relates to the query. It carries no units of days and gives no way to distinguish a 20-day entitlement from a 25-day one."
      }
    ],
    example: "A timetable on the station wall lists the towns served but omits departure times. Even a passenger at the right platform still needs a schedule before promising to arrive by noon."
  }
]);
mission('ai','retrieval',1,'Recover the missing clause','A policy assistant gives incomplete answers. The right document is indexed, but a chunk boundary separates the eligibility rule from its exception. You can inspect retrieved passages.', [
  {
    prompt: "What should you inspect before changing the answer model?",
    options: [
      {
        label: "Whether retrieved text holds rule and exception",
        feedback: "Trace one failed answer back to the passages the model actually received. If the exception disappeared before that point, improving how you fetch neighboring text directly addresses the observed omission."
      },
      {
        label: "Whether a larger model writes longer answers",
        feedback: "A larger model might explain an exception when it has the relevant clause. Seeing only the general rule leaves it guessing which of several possible exceptions the policy actually contains."
      },
      {
        label: "Whether temperature zero changes the wording",
        feedback: "Reduced randomness can make the same wording appear more consistently. Every run can still repeat the same incomplete rule when the exception is absent from the input."
      }
    ],
    example: "A cook keeps missing a recipe’s “except for fan ovens” instruction. Checking the photocopy on the workbench reveals that the second page is missing before anyone retrains the cook."
  },
  {
    prompt: "Which indexing change targets the boundary problem?",
    options: [
      {
        label: "Chunk by policy section with some overlap",
        feedback: "Keep a rule and the conditions that qualify it in the same policy section where practical. A small overlap lets a clause near an unavoidable cut appear with the sentence on either side."
      },
      {
        label: "Cut smaller fixed-size chunks with no overlap",
        feedback: "Smaller chunks can locate a precise phrase. With hard cuts and no shared text, the qualifying sentence is even more likely to sit outside the chunk that matched the general rule."
      },
      {
        label: "Embed each whole handbook as one vector",
        feedback: "A handbook-wide representation combines leave, travel and pay in one match. Sending the whole volume also spends context on unrelated material and makes it harder to isolate the relevant exception."
      }
    ],
    example: "A drama teacher gives actors each scene with the last line of the preceding scene. Even when the script is handed out in pieces, the next actor still has the cue for the entrance."
  },
  {
    prompt: "How do you test whether retrieval improved?",
    options: [
      {
        label: "Recall of required evidence in the top results",
        feedback: "Label which passages each test question needs and count how many appear in the top results. For this question, finding the rule alone earns only partial evidence coverage because the exception can change the answer."
      },
      {
        label: "Average similarity score of the top results",
        feedback: "A passage may score highly for discussing the rule in detail and still omit its exception. Averaging such scores can rise while the generator continues to miss exactly the evidence it needs."
      },
      {
        label: "Length of the generated answers",
        feedback: "An answer can grow by repeating the general rule or adding background. Its length reveals nothing about whether the search ever surfaced the qualifying clause."
      }
    ],
    example: "A proofreader needs a map and an errata slip to correct a guidebook. A search that finds six copies of the map still delivers only one of the two documents the task requires."
  }
]);
mission('ai','retrieval',2,'Size a knowledge index','A team has one million passages, each represented by 768 float32 values at four bytes each. Employees may search only documents they have permission to read.', [
  {
    prompt: "What must you clarify before choosing the retrieval service?",
    options: [
      {
        label: "How permissions and revocations are enforced",
        feedback: "Find out how the service checks the requester’s current permissions and how quickly a revocation takes effect. A stale permission record can expose a document even when the relevance ranking works perfectly."
      },
      {
        label: "Which index has the fastest public benchmark",
        feedback: "A benchmark can help compare speed once the service meets the access requirements. It says little about what happens to a former team member’s next query after access is revoked."
      },
      {
        label: "Whether embeddings hide the source text",
        feedback: "Representing a document as numbers does not decide who is entitled to read it. The retrieval system can still use those numbers to locate and return the restricted passage."
      }
    ],
    example: "A club changing its key system checks how quickly a departing member’s key stops opening the records room. Measuring how fast a new key opens the door answers a different purchasing question."
  },
  {
    prompt: "What is the raw vector footprint in decimal GB?",
    options: [
      {
        label: "About 3.07 GB",
        feedback: "Each passage needs 768 × 4 = 3,072 bytes. Multiplying by one million gives 3,072,000,000 bytes, or 3.072 decimal GB, before index structures, text or metadata."
      },
      {
        label: "About 0.77 GB",
        feedback: "There are 768 million values, but each occupies four bytes. Treating every value as one byte would describe a different representation and underestimates this one by a factor of four."
      },
      {
        label: "About 307 GB",
        feedback: "Dividing 3,072,000,000 bytes by one billion gives just over three decimal GB. A 307 GB result would require roughly one hundred times the stated raw data."
      }
    ],
    example: "An archivist has 1,000 folders containing 20 sheets each. With four printed labels per sheet, the order is for 80,000 labels. Counting only sheets would leave three quarters unlabeled."
  },
  {
    prompt: "Which design keeps restricted content out of model context?",
    options: [
      {
        label: "Enforce authorization during retrieval",
        feedback: "Check the requester’s current authorization before passing any text to the answer model. Then test the search with restricted users, since a filter can leave too few permitted passages to support a good answer."
      },
      {
        label: "Tell the model to withhold restricted text",
        feedback: "This sends the restricted passage into the model and relies on its judgment afterward. A mistake in the final wording can reveal a fact the requester was never allowed to receive."
      },
      {
        label: "Filter the citations shown to the user",
        feedback: "Removing a source link after drafting cannot remove facts already copied or paraphrased into the answer. The permission check has to govern the material used to compose it."
      }
    ],
    example: "An archivist puts only the folders a visitor may read on the reading-room table. Covering the restricted folder’s label after the visitor has read its contents comes too late."
  }
]);
mission('ai','eval',0,'Grade the answer key','A support assistant answers return-policy questions. You have a policy page and a set of questions with verified answers. Evaluation compares model behavior against explicit criteria.', [
  {
    prompt: "Which check measures answer correctness?",
    options: [
      {
        label: "Compare each claim with the policy",
        feedback: "Break the answer into claims about eligibility, deadlines and exceptions, then check each against the applicable policy. Also check for a missing condition that would lead the customer to the wrong decision."
      },
      {
        label: "Score fluency and politeness",
        feedback: "A courteous reply can confidently offer a refund after the actual deadline. A tone score could reward the wording even as the customer follows incorrect advice."
      },
      {
        label: "Ask the model if it is sure",
        feedback: "Asking the same model how sure it feels adds another prediction from the system being tested. It gives you no independent way to catch an invented return window."
      }
    ],
    example: "A tour guide can tell a polished story about a painting’s donor. A curator checks the name and date against the acquisition record before judging the story accurate enough for visitors."
  },
  {
    prompt: "Why keep a held-out question set?",
    options: [
      {
        label: "To estimate quality on unseen cases",
        feedback: "Keep some representative questions out of prompt development so their answers have no influence on the design. Scoring them later estimates how the system will handle unfamiliar questions."
      },
      {
        label: "To give the prompt more examples",
        feedback: "Examples in a prompt can teach the desired answer format. Once the model sees those questions or their answers, performance on them can no longer serve as an independent test."
      },
      {
        label: "To make the scores rise over time",
        feedback: "A new test set may reveal weaknesses and make the score fall. Its job is to estimate performance honestly enough to decide whether a revision helped."
      }
    ],
    example: "A music teacher reserves an unfamiliar piece for a sight-reading exam. After a pupil has rehearsed that piece, playing it smoothly says much less about sight-reading."
  },
  {
    prompt: "A correct answer uses different wording. How should it score?",
    options: [
      {
        label: "Accept it if the meaning meets the rubric",
        feedback: "Check whether the answer preserves the policy’s facts, scope and qualifying conditions. “By the end of day seven” and “within the first week” can satisfy the same rubric if the start point is the same."
      },
      {
        label: "Fail it unless the wording matches exactly",
        feedback: "Exact wording is appropriate for a required identifier or a quotation. A free-text policy answer can give precisely the right instruction using different words, so literal matching creates false failures."
      },
      {
        label: "Accept it if it reuses the same key words",
        feedback: "“Opened items qualify” and “opened items never qualify” share most of their words. A keyword score can therefore accept an answer that reverses the customer’s eligibility."
      }
    ],
    example: "A dance examiner accepts “turn halfway round” for “rotate 180 degrees.” A dancer who repeats the word “turn” but makes a full circle performs a different move."
  }
]);
mission('ai','eval',1,'Catch a hidden regression','A new assistant scores 90 percent overall against 88 percent before, with no uncertainty reported yet. It handles routine questions well, but bilingual support agents report regressions on Spanish refund requests.', [
  {
    prompt: "Which comparison should you run?",
    options: [
      {
        label: "Paired old and new answers on Spanish refunds",
        feedback: "Give both versions the same labeled Spanish refund cases and compare where their answers differ. Routine English questions can improve enough to lift the overall average while Spanish refund quality falls."
      },
      {
        label: "The overall average again with more English cases",
        feedback: "Adding English cases gives a clearer picture of English performance. If they dominate the sample, the customers reporting the problem have even less influence on the overall score."
      },
      {
        label: "The new model’s answers on Spanish refunds only",
        feedback: "The new model alone can show that a Spanish answer is wrong. Calling it a regression also requires evidence that the old version handled comparable cases better."
      }
    ],
    example: "A bus operator changes its timetable and complaints rise on one evening route. Comparing old and new timings for the same evening stops tests that complaint even if punctuality across the city improved."
  },
  {
    prompt: "The slice contains three examples. What strengthens the conclusion?",
    options: [
      {
        label: "Add representative labeled cases for that slice",
        feedback: "Add independently chosen Spanish refund questions reflecting the language and situations customers actually use. On three examples, changing a single verdict moves the score by about 33 percentage points."
      },
      {
        label: "Repeat those same three labeled cases 100 times",
        feedback: "Repeating a case can reveal whether outputs vary between runs. It cannot show whether the other Spanish refund phrasing customers use has the same problem."
      },
      {
        label: "Discard the slice",
        feedback: "Three complaints provide weak evidence about how common a problem is, but they identify a question worth testing. Dropping the group turns a lack of evidence into a blind spot."
      }
    ],
    example: "Three damp seats at the front of a theatre prompt staff to inspect seats from several rows after the next rain. Checking those same three seats a hundred times says little about leaks elsewhere in the hall."
  },
  {
    prompt: "How should you judge two plausible answers?",
    options: [
      {
        label: "Blind reviewers to model identity and share a rubric",
        feedback: "Hide the version labels and give reviewers the same criteria for facts and completeness. Vary or reverse presentation order when judging pairs, since the first answer shown can influence a preference."
      },
      {
        label: "Tell reviewers which answer came from the newer model",
        feedback: "Knowing which answer comes from the new release can create expectations about improvement or novelty. Two identical answers could then get different treatment for reasons unrelated to their content."
      },
      {
        label: "Prefer whichever answer explains in more detail",
        feedback: "Extra detail helps when the rubric calls for an exception or an explanation. It also gives a model room to repeat itself or introduce a wrong fact, so length alone cannot decide which response deserves credit."
      }
    ],
    example: "At a jam competition, judges taste numbered jars against the same criteria for flavor and texture. A famous label or a longer maker’s note should have no influence on the tasting score."
  }
]);
mission('ai','eval',2,'Choose a launch threshold','A detector flags urgent requests for a person. On a representative evaluation set it flags 100 tickets, of which 80 are truly urgent. The set contains 120 truly urgent tickets overall.', [
  {
    prompt: "Which cost needs clarification before choosing the threshold?",
    options: [
      {
        label: "The cost of missed cases versus extra reviews",
        feedback: "For each candidate cutoff, ask how many urgent tickets would wait and how many additional reviews staff would need. The right balance depends on the consequences of a missed urgent case and the available review capacity."
      },
      {
        label: "The threshold that maximizes plain accuracy",
        feedback: "Plain accuracy charges one error for a missed urgent ticket and one for an unnecessary review. If their consequences differ, the most accurate threshold can still be a poor operational choice."
      },
      {
        label: "The default 0.5 cutoff from the library",
        feedback: "A library default makes a classifier easy to run. It has no knowledge of the queue’s staffing limit, the cost of a missed escalation or how well the scores are calibrated here."
      }
    ],
    example: "A ceramics shop deciding when to recheck a kiln firing weighs the cost of opening a sound batch against the loss from selling fragile mugs. Changing either cost can change the best inspection threshold."
  },
  {
    prompt: "What are precision and recall here?",
    options: [
      {
        label: "80% precision and about 67% recall",
        feedback: "Of 100 flags, 80 are truly urgent, so a reviewer finds an urgent ticket 80% of the time. Of all 120 urgent tickets, only those same 80 were flagged, putting recall at about 67%."
      },
      {
        label: "About 67% precision and 80% recall",
        feedback: "The fraction of all urgent tickets caught is recall. Precision asks what a reviewer encounters in the flagged pile, so it divides the 80 true flags by 100 flags."
      },
      {
        label: "80% precision and 100% recall",
        feedback: "Finding 80 genuinely urgent tickets among the flags is compatible with missing others outside that queue. The verified set includes 40 such misses, which rules out complete recall."
      }
    ],
    example: "A sorter pulls 100 apples for bruising and a grader confirms bruises on 80. When the grader finds 40 more bruised apples in the bins, the sorter’s selections are 80% precise and catch two thirds of the bruises."
  },
  {
    prompt: "Missed cases are very costly. What experiment follows?",
    options: [
      {
        label: "Lower the threshold and measure recall plus review workload",
        feedback: "Lowering the cutoff includes tickets whose scores previously fell just short. On the same labeled set, count newly caught urgent cases and added reviews to see whether the extra workload is justified."
      },
      {
        label: "Raise the threshold to catch more tickets",
        feedback: "With higher scores indicating urgency, raising the cutoff makes a ticket harder to flag. Existing misses stay missed, and some previously detected urgent tickets may drop out too."
      },
      {
        label: "Raise the threshold and report overall accuracy",
        feedback: "Higher accuracy can come from having fewer false alarms on common routine tickets. A stricter cutoff could still lose more urgent tickets, the failure the team says is expensive."
      }
    ],
    example: "A museum inspector lowers the size of crack that earns a vase a second look. More small cracks are caught, and more sound vases are held up, so the museum counts both before changing its rule."
  }
]);
mission('ai','inference',0,'Trim a slow response','A text model reads input tokens and emits output tokens. In this workload the long generated answer dominates total time. The interface needs only a short category label.', [
  {
    prompt: "Which change directly targets the bottleneck?",
    options: [
      {
        label: "Ask for the label only and cap output length",
        feedback: "Ask for just the category, because each additional output token adds a decoding step. An output cap limits excess generation, and the instruction helps the model put the useful label within that limit."
      },
      {
        label: "Keep the long answer and stream every token",
        feedback: "Streaming can let a user see early words sooner while later ones are still generated. If the consumer needs only a final category, paying for a long explanation still delays completion."
      },
      {
        label: "Shorten the input and keep the long answer",
        feedback: "A shorter input can save prompt-processing time. Here most elapsed time comes after the input is read, so leaving the long answer intact leaves the main delay in place."
      }
    ],
    example: "A race marshal asks a timekeeper to call only the winner’s bib number. Reading a full lap-by-lap account through a louder microphone lets the crowd hear it sooner but still makes them wait for the result."
  },
  {
    prompt: "Streaming begins earlier. What improves first?",
    options: [
      {
        label: "Time until the first text appears",
        feedback: "Streaming can deliver the first words before the final word exists. Measure the wait until the first visible text separately from the wait for a complete response."
      },
      {
        label: "Total number of output tokens",
        feedback: "Changing when generated pieces are delivered does not ask the model for a shorter answer. A 200-token response can still take 200 output tokens when sent in small pieces."
      },
      {
        label: "Correctness of the final label",
        feedback: "Earlier display can make the interface feel quicker. A wrong label remains wrong whether it arrives in one piece or several."
      }
    ],
    example: "A bakery brings the first tray of rolls to the counter while the second tray is still baking. Customers can buy a roll sooner even though the final tray comes out at the usual time."
  },
  {
    prompt: "What should you check after tightening the limit?",
    options: [
      {
        label: "Whether labels are complete and valid",
        feedback: "Try all allowed labels, especially the longest, and inspect completion status and the actual output. A cutoff might leave “needs rev” where the consumer requires the whole label “needs review.”"
      },
      {
        label: "Whether the average latency fell",
        feedback: "Lower latency is desirable once a correct label is delivered. Returning half a label also looks fast in the average, even though the consumer must reject or retry it."
      },
      {
        label: "Whether input token counts fell",
        feedback: "The input can be identical before and after this change. The risk lies in how much output can be completed, so counting input tokens cannot reveal a clipped label."
      }
    ],
    example: "A sign painter shortens the space for platform names. Checking that “West” fits proves little until “West Junction” also fits in full and passengers can distinguish the two stops."
  }
]);
mission('ai','inference',1,'Batch the nightly summaries','A nightly batch summarizes archived notes. Results are due by morning. A separate interactive assistant has a tight time-to-first-token target and shares your compute budget.', [
  {
    prompt: "Which workload can best trade waiting time for throughput?",
    options: [
      {
        label: "The overnight summaries",
        feedback: "The overnight work has time to accumulate and can group requests to make efficient use of shared compute. Keep an eye on the morning deadline as the batch grows."
      },
      {
        label: "The interactive assistant",
        feedback: "A long wait to form a fixed batch consumes the interactive first-token budget before generation begins. Interactive serving can still use continuous batching that admits ready requests promptly."
      },
      {
        label: "Both, with one shared wait window",
        feedback: "A single long window delays live conversations, while a single short one can waste the night job’s flexibility. The two workloads have different amounts of time available to wait."
      }
    ],
    example: "A laundry can group tomorrow’s hotel sheets into full loads overnight. A diner waiting for the only clean tablecloth before opening cannot afford the same wait."
  },
  {
    prompt: "How can you protect interactive capacity?",
    options: [
      {
        label: "Reserve capacity or priority for interactive work",
        feedback: "Leave room in the shared compute schedule for interactive work or give it timely priority. Then a surge of archived notes cannot occupy every slot just as customers start conversations."
      },
      {
        label: "Serve all requests strictly in arrival order",
        feedback: "Arrival order treats a summary due tomorrow as equally urgent as a customer waiting now. A whole night’s summaries could reach the queue ahead of the next live request."
      },
      {
        label: "Raise the maximum batch size for all traffic",
        feedback: "Increasing the batch limit can raise throughput at some loads. A busy batch can also use more memory or take longer per step, and the new limit reserves no capacity for interactive requests."
      }
    ],
    example: "A print shop keeps one press slot free for customers collecting short jobs at the counter. Without it, an early order for tomorrow’s 5,000 menus can occupy every press when a customer needs ten invitations."
  },
  {
    prompt: "Which metric verifies the tradeoff?",
    options: [
      {
        label: "Batch completion time and interactive tail latency",
        feedback: "Check when the last nightly summary completes and how long the slowest fraction of live requests waits for first text. Both can meet their targets, or one can deteriorate while the other improves."
      },
      {
        label: "Only GPU utilization",
        feedback: "Full GPUs tell you the equipment is busy. They can be busy finishing summaries too late for morning while live users are still waiting for a turn."
      },
      {
        label: "Only total prompt count",
        feedback: "A count can show how much work arrived or completed over a long interval. It does not show whether the last summary missed breakfast or whether a few live users waited much longer than the rest."
      }
    ],
    example: "A caterer tracks when the last lunchbox is delivered and how long the slowest table waits for its first course. A busy kitchen can disappoint both groups while every cook is occupied."
  }
]);
mission('ai','inference',2,'Price the answer service','A service handles 50,000 queries per day. Each uses 1,000 input tokens and 200 output tokens. Assume $2 per million input tokens and $8 per million output tokens.', [
  {
    prompt: "What must you pin down for a defensible cost estimate?",
    options: [
      {
        label: "Token and traffic distributions, retries included",
        feedback: "Estimate input and output volumes separately across the actual traffic mix, including repeated calls that incur charges. A few long answers or a spike in retries can move the bill even when a typical successful call looks cheap."
      },
      {
        label: "The model’s maximum context window size",
        feedback: "The context window is a ceiling on what one request can hold. Multiplying it by query volume would price every request as if it filled that ceiling and would still leave output usage unresolved."
      },
      {
        label: "The token count of one typical test request",
        feedback: "One test request can validate the arithmetic. Forecasting the bill also requires the mix of short and long exchanges, how many requests arrive, and how many billable attempts each takes."
      }
    ],
    example: "A dressmaker estimates a month’s cloth from actual orders by dress size and allows for recuts. The biggest dress the cutting table can hold says little about how much cloth the month will use."
  },
  {
    prompt: "What daily token spend follows from the stated averages?",
    options: [
      {
        label: "$180",
        feedback: "The day contains 50 million input tokens, costing 50 × $2 = $100. It also contains 10 million output tokens at $8 per million, adding $80 for a $180 total."
      },
      {
        label: "$100",
        feedback: "This correctly pays for reading the 50 million input tokens. Generating 200 tokens on each of 50,000 queries creates a second billable total of ten million output tokens."
      },
      {
        label: "$480",
        feedback: "Charging all 60 million tokens at $8 per million gives $480. The stated price applies that higher rate only to the ten million generated tokens."
      }
    ],
    example: "A warehouse receives 50 pallets at $2 per pallet and delivers ten at $8 per pallet. The bill is $100 for receipt and $80 for delivery because the two kinds of handling have different rates."
  },
  {
    prompt: "A shorter answer format halves output length. What validates adoption?",
    options: [
      {
        label: "Check quality and completion alongside measured savings",
        feedback: "Halving output tokens would reduce the $80 output component to $40 and leave the $100 input component intact. Check real usage and whether users still receive complete, correct answers before counting the $40 daily saving."
      },
      {
        label: "Assume total spend halves",
        feedback: "Only the output component halves under the stated change. With the same number and size of inputs, the projected total moves from $180 to $140."
      },
      {
        label: "Ignore actual token usage",
        feedback: "A shorter target can still produce variable-length answers, and an incomplete answer can trigger another call. Actual usage and completion rates show whether the expected savings survive real traffic."
      }
    ],
    example: "A theatre halves the length of its printed program to save paper. It still pays the same setup fee, and patrons need the cast list to remain legible before the shorter program is worthwhile."
  }
]);
mission('ai','monitor',0,'Watch a model in production','A deployed assistant responds successfully to every HTTP request. Support staff still report incorrect answers. Service health and answer quality measure different aspects of the product.', [
  {
    prompt: "What signal would reveal the reported issue?",
    options: [
      {
        label: "Sampled answers checked against references",
        feedback: "Take a sample of what staff and customers actually received and check its factual claims against current references. That measures the failure being reported even when every response arrives successfully."
      },
      {
        label: "HTTP error rate on the answer endpoint",
        feedback: "An HTTP success confirms that the endpoint delivered a response. It can deliver an incorrect refund deadline as successfully as a correct one, so error counts may stay at zero throughout the problem."
      },
      {
        label: "Tail latency for each model version",
        feedback: "Tail latency reveals unusually slow responses and is worth measuring for speed complaints. The fastest and slowest replies can both contain the same incorrect policy."
      }
    ],
    example: "Every restaurant order can leave the kitchen on time while several diners receive the wrong dish. Comparing plates with their order slips detects the mistake a serving-time chart misses."
  },
  {
    prompt: "What should accompany a quality sample?",
    options: [
      {
        label: "Model and prompt versions",
        feedback: "Attach the model and prompt versions used for that specific answer. Grouping failures by those versions can reveal whether a changed instruction or a model release coincided with the decline."
      },
      {
        label: "Every user’s full account data",
        feedback: "Full account histories can contain sensitive details unrelated to the mistake. A reference answer, necessary case details and the release identifiers provide a more focused record for investigating it."
      },
      {
        label: "The server’s uptime figure",
        feedback: "Uptime can establish whether the service was reachable. It cannot tell you which prompt instructed the model on the individual answer a reviewer marked wrong."
      }
    ],
    example: "A cheesemaker marks each tasting sample with its batch and recipe revision. If a batch tastes unusually salty, those marks lead back to the recipe used without collecting personal details about everyone who tasted it."
  },
  {
    prompt: "A quality score falls after release. What should you compare?",
    options: [
      {
        label: "The previous version on equivalent cases",
        feedback: "Score old and new versions on the same representative cases using the same references. If the new version fails cases the old one got right, you have isolated a concrete difference worth tracing."
      },
      {
        label: "Last month’s average on different cases",
        feedback: "Last month might have contained easier questions or different policy categories. A lower score this month could reflect the changed mix even if the two versions behave identically on any given case."
      },
      {
        label: "The new version’s fastest responses",
        feedback: "Selecting by speed can exclude precisely the complex questions where answers deteriorated. Without equivalent old and new responses, the sample cannot distinguish a release issue from case difficulty."
      }
    ],
    example: "A baker compares old and new yeast by splitting the same dough recipe into matched batches. Comparing today’s rye loaf with last month’s white bread would leave several reasons for a poorer rise."
  }
]);
mission('ai','monitor',1,'Diagnose the drifting inbox','A classifier’s predicted-label distribution shifts after a product launch. Ground-truth labels arrive a week later. The changed distribution is an early warning, and the launch may have genuinely changed customer needs.', [
  {
    prompt: "What should you do first?",
    options: [
      {
        label: "Inspect input mix and sample by segment",
        feedback: "Compare incoming topics and inspect examples within affected segments. A new product may legitimately attract a new kind of question, while unchanged customer requests receiving different wrong labels point toward a classifier problem."
      },
      {
        label: "Roll back because the mix has changed",
        feedback: "Rolling back could restore an older model during a genuine change in demand. A changed share of predictions alone cannot tell you whether those predictions are correct."
      },
      {
        label: "Wait a week and act only on true labels",
        feedback: "The delayed labels will give a stronger quality measure later. Inspecting input changes and sampling cases now can identify a broken field or an unexpected new topic while a week of tickets is still arriving."
      }
    ],
    example: "A grocer sells more umbrellas after a rainy weekend. Before blaming the till records, the owner compares the weather and checks a sample of actual sales slips for mistaken entries."
  },
  {
    prompt: "How should delayed labels be used?",
    options: [
      {
        label: "Join on prediction ID and model version",
        feedback: "Keep the original prediction tied to its unique event and the version that made it. When truth arrives later, you can measure exactly what customers experienced, even if the model has since changed."
      },
      {
        label: "Re-run old inputs through the newest model",
        feedback: "Replaying past inputs through a new model can assess how a proposed fix might have behaved. It overwrites the historical comparison if you use those fresh answers to judge the earlier deployment."
      },
      {
        label: "Match them to predictions by date alone",
        feedback: "Thousands of tickets may be handled on the same date, possibly by different releases. A date-only match can attach another customer’s outcome to a prediction and create errors that never occurred."
      }
    ],
    example: "A shoe repairer attaches a numbered claim ticket and the repairer’s initials to each pair. A complaint a week later can be linked to the actual job, even when dozens of pairs left on the same day."
  },
  {
    prompt: "One small segment regresses badly. What makes that visible?",
    options: [
      {
        label: "Per-segment error rates with sample counts",
        feedback: "Measure errors among the labeled cases in each segment and show the number of observations alongside the percentage. A 50% rate from one miss in two cases carries different evidence from fifty misses in a hundred."
      },
      {
        label: "Total ticket volume across segments",
        feedback: "Total volume helps quantify how many people may be affected once you know the error rate. Volume alone cannot reveal that a small group receives the wrong answer almost every time."
      },
      {
        label: "Average model confidence overall",
        feedback: "High confidence on a large routine segment can dominate an average. The model can also be very sure about its wrong answers in the smaller group, so confidence alone may move little."
      }
    ],
    example: "A school checks choir auditions by voice part. Missing two of four altos is a different problem from missing two of eighty sopranos, even though the total number of auditions looks healthy."
  }
]);
mission('ai','monitor',2,'Canary a new assistant','A service receives 40,000 requests per hour. A new model will initially serve five percent. Human review capacity is 100 responses per hour and labels arrive with a delay.', [
  {
    prompt: "Which release criterion should be agreed before rollout?",
    options: [
      {
        label: "Quality and latency guardrails with rollback triggers",
        feedback: "Agree on acceptable quality, response-time limits and what evidence triggers holding or rolling back the release. Deciding this in advance gives the team a consistent response to a fast model whose answers deteriorate."
      },
      {
        label: "A plan to judge the results once the traffic is in",
        feedback: "Choosing a threshold after seeing the results lets an attractive speedup influence how much quality loss seems acceptable. People evaluating the same release can then reach different rollout decisions."
      },
      {
        label: "No server errors during the first hour of traffic",
        feedback: "A server can return every request successfully while the model gives incorrect advice. One quiet hour also may end before the human labels arrive, leaving the quality criterion unobserved."
      }
    ],
    example: "Before trying a new glaze, a potter decides how much color variation and how many cracked pieces a batch can tolerate. Once a particularly beautiful batch emerges, those pre-agreed limits still govern whether it goes on sale."
  },
  {
    prompt: "How much canary traffic can the reviewers inspect if dedicated to it?",
    options: [
      {
        label: "5% of the canary responses",
        feedback: "Five percent of 40,000 gives 2,000 canary responses per hour. Dedicating all 100 reviews to them covers 100/2,000 = 5%, so 1,900 canary responses remain unreviewed that hour."
      },
      {
        label: "100% of the canary responses",
        feedback: "Reviewing every canary response would take 2,000 reviews an hour. The available team can inspect only one in twenty, even when it spends no time on the existing version."
      },
      {
        label: "0.25% of the canary responses",
        feedback: "One hundred divided by 40,000 is 0.25%, which measures review capacity against the entire service. The question asks about coverage within the smaller 2,000-response canary group."
      }
    ],
    example: "A mill packs 2,000 bags with a new seal and 38,000 with the old one. Inspecting 100 new seals covers one in twenty of the trial bags, even though it is only one in four hundred of all bags."
  },
  {
    prompt: "Quality labels are still pending. How should expansion proceed?",
    options: [
      {
        label: "Hold until the evidence meets the guardrails",
        feedback: "Keep exposure at its current level until enough labels arrive to assess the agreed quality criterion. Compare with a concurrent control on comparable traffic so a change in customer questions does not masquerade as a release effect."
      },
      {
        label: "Expand, since no failures have been labeled",
        feedback: "No labeled failures can simply mean no outcomes have been labeled yet. Increasing traffic at this point exposes more people while leaving the important quality question unanswered."
      },
      {
        label: "Expand if latency beats last month’s figure",
        feedback: "A faster response is valuable, but last month’s users may have brought a different mix of questions. Even a speedup confirmed on matched traffic would leave the pending quality requirement unresolved."
      }
    ],
    example: "A pottery studio tests new handles on a small run of mugs. Quick assembly is promising, but the studio waits for the fired mugs to come out before expanding a design whose handles may crack in the kiln."
  }
]);

// Deep-dive missions. Workloads and prices are exercise assumptions.
TRACKS.systems.topics.push(['latency2','Request flow & latency · Deep dive'],['balancing2','Load balancing · Deep dive'],['caching2','Caching · Deep dive'],['consistency2','Data & consistency · Deep dive'],['queues2','Queues & retries · Deep dive'],['reliability2','Reliability · Deep dive']);
TRACKS.ai.topics.push(['baseline2','Models & baselines · Deep dive'],['prompt2','Prompts & security · Deep dive'],['retrieval2','Retrieval · Deep dive'],['eval2','Evaluation · Deep dive'],['inference2','Inference · Deep dive'],['monitor2','Monitoring · Deep dive']);
mission('systems','latency2',2,'Tame the fan-out tail','A page calls 100 shards in parallel and waits for all of them. Assume each shard independently takes over one second 1 percent of the time. Shard reads are safe to repeat.', [
  {
    prompt: "How often does a page take over one second?",
    options: [
      {
        label: "About 63% of the time",
        feedback: "The page is on time only if all 100 independent shard reads are on time. That happens with probability 0.99¹⁰⁰, about 37%, leaving about 63% of pages waiting past one second."
      },
      {
        label: "About 1% of the time",
        feedback: "One percent describes the chance for a single shard. A page gives any of 100 shards a chance to delay it because it waits for the last reply."
      },
      {
        label: "About 100% of the time",
        feedback: "Adding the individual probabilities counts a page twice when two shards are slow. One slow shard per page on average still allows some pages to have none and others to have several."
      }
    ],
    example: "A printer needs 100 independently proofread labels for a set. If each label has a 1% chance of needing a correction, roughly six in ten sets need at least one correction before shipping."
  },
  {
    prompt: "A hedge sends a second copy after the first exceeds the shard’s 95th-percentile latency. About how much extra load does that add?",
    options: [
      {
        label: "About 5%",
        feedback: "About 95 of every 100 reads finish by the delay. The remaining five trigger one extra request each, so 100 original reads generate about 105 requests under this timing distribution."
      },
      {
        label: "About 100%",
        feedback: "Doubling requests would mean sending the backup immediately for every read. Waiting for the threshold skips the extra copy for the many reads that already finished."
      },
      {
        label: "About 95%",
        feedback: "The 95% are the reads that have usually finished before the timer expires. Charging them for a backup reverses which side of the threshold triggers work."
      }
    ],
    example: "A florist gets 95 of every 100 delivery confirmations by noon. Calling a backup courier only for the five still missing adds about five calls per 100 orders."
  },
  {
    prompt: "When is hedging least likely to help?",
    options: [
      {
        label: "All replicas are overloaded",
        feedback: "When replicas share the same bottleneck, the backup joins a queue that is already full. Sending more copies can make both the original and the backup wait longer."
      },
      {
        label: "One replica pauses briefly",
        feedback: "A pause isolated to one replica is a good reason to try a second healthy one. The second reply can arrive while the original replica is still paused."
      },
      {
        label: "Slowness is independent",
        feedback: "With independent delays, a slow first replica tells you little about the second one’s speed. A second copy therefore has a chance to finish early enough to help."
      }
    ],
    example: "Ordering a second taxi helps when the first driver has a flat tyre. If both taxis must cross the same closed bridge, the second booking adds a car to the queue."
  }
]);
mission('systems','balancing2',2,'Reshard without a cold start','A cache tier grows from 10 to 11 nodes. It serves 10,000 reads per second with a 95 percent hit rate. The database safely serves 800 reads per second. Moved keys start cold. Assume uniform keys and traffic.', [
  {
    prompt: "With hash(key) mod N, about what share of keys changes node?",
    options: [
      {
        label: "About 91%",
        feedback: "The two remainder patterns repeat together every 110 hash values. Only ten values in each block keep the same remainder, so 100 of 110 keys move on average under uniform hashing."
      },
      {
        label: "About 9%",
        feedback: "One eleventh is the share ending up on the added node. Changing the divisor also reassigns many keys between the original ten nodes, such as hash 11 moving from node 1 to node 0."
      },
      {
        label: "About 50%",
        feedback: "There is no toss-up between keeping and moving. A key stays only when its remainders on division by ten and eleven agree, which happens about once in eleven cases."
      }
    ],
    example: "A teacher deals 110 numbered worksheets around ten desks, then deals them again around eleven. The first ten sheets return to the same desks, but the eleventh goes to the new desk and the pattern shifts."
  },
  {
    prompt: "With ideal consistent hashing, about what share moves?",
    options: [
      {
        label: "About 9%",
        feedback: "In an ideally balanced layout, the eleventh node takes responsibility for one eleventh of the key space. Owners of the remaining ten elevenths keep their keys and their warm entries."
      },
      {
        label: "About 91%",
        feedback: "Moving about 91% follows from recalculating every remainder after changing the divisor. Consistent hashing can keep the existing owners for all ranges outside the new node’s share."
      },
      {
        label: "None at all",
        feedback: "If no keys moved, the added node would own nothing and supply no extra capacity. Under the stated ideal balance it must take about one eleventh of the work."
      }
    ],
    example: "A library adds a shelf and moves only enough labelled sections to fill its share. Books outside those sections stay on their familiar shelves, so most readers find them where they were."
  },
  {
    prompt: "Right after the consistent-hash change, can the database take the misses?",
    options: [
      {
        label: "No, about 1,364 reads/s",
        feedback: "All reads sent to the new node miss initially, about 909 per second. The old nodes still miss on 5% of their roughly 9,091 reads, another 455, taking the total to about 1,364 against a limit of 800."
      },
      {
        label: "Yes, about 500 reads/s",
        feedback: "The warm 500 assumes the original 95% hit rate still applies across all requests. About 864 former hits per second now reach cold entries, in addition to those 500 ordinary misses."
      },
      {
        label: "Yes, about 455 reads/s",
        feedback: "About 455 counts misses on the ten elevenths of traffic that stayed on warm nodes. It omits the entire one eleventh going to the cold node, where every initial read misses."
      }
    ],
    example: "A fair opens an eleventh information booth without any maps. All its visitors ask headquarters for directions, on top of the small fraction who already needed help at the other ten booths."
  }
]);
mission('systems','caching2',2,'Survive the expiring key','One popular key receives 2,000 requests per second. Recomputing it takes 0.3 seconds. Ten application servers share a cache and a database. The key has just expired.', [
  {
    prompt: "With no coordination, about how many recomputations can start before the first one refills the key?",
    options: [
      {
        label: "About 600",
        feedback: "For the first 0.3 seconds the cache still looks empty to every arrival. At 2,000 arrivals per second, roughly 600 requests can start fetching the same value before any one returns."
      },
      {
        label: "About 10",
        feedback: "Ten counts the application servers, but an individual server can accept many requests during a single slow fetch. With no sharing of in-flight work there is no one-fetch-per-server limit."
      },
      {
        label: "About 1",
        feedback: "A miss starts a fetch for the caller that saw it. Later callers have no indication that the first fetch is underway, so they can each start another."
      }
    ],
    example: "A bakery’s counter card is blank for three minutes while a clerk fetches a price. If ten visitors a minute each ask a different available clerk to check, the same missing price can prompt 30 trips."
  },
  {
    prompt: "Each server now allows one in-flight recomputation per key. What is the worst case?",
    options: [
      {
        label: "Up to 10",
        feedback: "The first caller on each server starts a refresh and later local callers wait for that result. If all ten servers see a miss before any fill completes, ten refreshes can still start."
      },
      {
        label: "Exactly 1",
        feedback: "A process can tell its own callers to wait, but callers on nine other servers cannot see its in-memory work. One refresh globally would require coordination across those servers."
      },
      {
        label: "Up to 600",
        feedback: "Six hundred callers can still arrive while the key is cold. Sharing work within each server means many of them wait for the same result instead of each contacting the database."
      }
    ],
    example: "Ten classrooms each send at most one pupil to check the hall booking while their classmates wait. The office can still receive ten pupils if no classroom knows another has already asked."
  },
  {
    prompt: "A reader loads v1. A writer commits v2 and deletes the key. Then the reader fills the cache. What is cached?",
    options: [
      {
        label: "v1, now stale",
        feedback: "The reader fetched v1 before the edit, then stored it after the deletion, leaving v1 available again. A lease revoked by the writer or a check of the version before filling can reject the outdated write."
      },
      {
        label: "v2, being newest",
        feedback: "The database now contains v2, but the reader is carrying the v1 it already fetched. An unconditional cache write accepts that value without comparing its version to the database."
      },
      {
        label: "Nothing at all",
        feedback: "The deletion clears whatever was present at that instant. It cannot prevent a later reader from putting an old value back unless the fill is checked."
      }
    ],
    example: "A stage manager removes an outdated cast list after a role changes. A runner then pins up a photocopy made that morning, so people see the old cast again unless someone checks the revision."
  }
]);
mission('systems','consistency2',2,'Keep one doctor on call','A rota requires at least one doctor on call. Two are on call. Two concurrent PostgreSQL transactions each read that count, then remove a different doctor if the count is above one.', [
  {
    prompt: "Under Repeatable Read, how many doctors can remain on call?",
    options: [
      {
        label: "Zero",
        feedback: "Each transaction sees two doctors in its snapshot, making its own removal appear safe. They update different rows, so both can commit under PostgreSQL Repeatable Read and leave nobody on call."
      },
      {
        label: "One",
        feedback: "One would remain if the second decision saw the first doctor’s departure. Both transactions can make their decisions from snapshots that still include that doctor."
      },
      {
        label: "Two",
        feedback: "Repeatable Read gives each doctor a stable view, which lets the original count of two persist inside each transaction. Nothing in this schedule requires both departures to be rejected."
      }
    ],
    example: "Two lifeguards each glance up, see the other on duty and leave by different doors. Their individual checks can both be accurate at the time and still leave the pool unattended."
  },
  {
    prompt: "Which change protects the rule?",
    options: [
      {
        label: "Serializable, with retry on failure",
        feedback: "No serial order permits both departures. PostgreSQL Serializable can reject a conflicting transaction, and rerunning the whole decision lets it see the single doctor who remains and decline the removal."
      },
      {
        label: "Read Committed inside a transaction",
        feedback: "Read Committed can expose a newer value to a later statement, but both doctors can still finish their count before either writes. Putting the two steps in a transaction at that level leaves this outcome possible."
      },
      {
        label: "A longer delay between read and write",
        feedback: "Waiting does not give either transaction exclusive control of the roster. It can give the other doctor time to make the same decision from the same count."
      }
    ],
    example: "An event steward processes break requests one at a time and checks the roster again for each request. Two simultaneous slips then grant one break and keep the other steward on duty."
  },
  {
    prompt: "A store has N=3 replicas, writes to W=2 and reads from R=2. What does R+W>N give?",
    options: [
      {
        label: "Read and write sets overlap",
        feedback: "With three fixed replicas, any group of two readers must include at least one of the two replicas that acknowledged the write. The overlap is a fact about one replica set and says nothing by itself about coordinating changes across records."
      },
      {
        label: "Serializable transactions",
        feedback: "Serializable transactions require a result consistent with executing transactions one after another. Knowing a reader contacted one writer’s replica gives no such ordering for a transaction that changes several records."
      },
      {
        label: "Safety with all replicas down",
        feedback: "Both operations require two replies. With all replicas down there are no replies, and even a single surviving replica would be insufficient for either quorum."
      }
    ],
    example: "Two of three stage managers initial a cue change. If you ask any two managers, at least one initialled it, though that overlap alone cannot settle which of several different cues should run first."
  }
]);
mission('systems','queues2',2,'Contain the retry storm','A request passes through three layers above a database. During an incident, every attempt fails. Separately, a worker fleet drains a backlog through a capped partner API.', [
  {
    prompt: "Each of the three layers retries three times. How many database attempts can one request cause?",
    options: [
      {
        label: "64",
        feedback: "Each layer makes four attempts, counting its first call and three retries. Every outer attempt starts a fresh set beneath it, so one failed user request can reach the database 4 × 4 × 4 = 64 times."
      },
      {
        label: "12",
        feedback: "Adding four attempts at each layer counts each lower-level retry cycle only once. Here the outer layer can start four whole middle-layer cycles, each of which can start four whole inner cycles."
      },
      {
        label: "27",
        feedback: "Three cubed would fit a limit of three total attempts per layer. The first call happens before any retry, bringing each factor to four."
      }
    ],
    example: "An organiser sends four duplicate request slips to a coordinator. If each slip produces four notes to a foreman and each note produces four calls to a supplier, the supplier gets 64 calls."
  },
  {
    prompt: "New jobs arrive at 100/s. The partner caps attempts at 110/s and 10% of attempts fail and requeue. With workers at the cap, what happens to the backlog?",
    options: [
      {
        label: "It grows by 1/s",
        feedback: "At the cap, 110 attempts yield 99 successful completions per second on average. The 11 failures still need work, so 100 fresh arrivals minus 99 completions leaves one more job waiting each second."
      },
      {
        label: "It shrinks by 10/s",
        feedback: "A surplus of ten would require all 110 attempts to complete jobs. The failures spend 11 of those slots each second without removing their jobs from the workload."
      },
      {
        label: "It holds steady",
        feedback: "To break even the partner must complete 100 per second. At a 90% success rate that takes about 111.1 attempts per second, just above the cap."
      }
    ],
    example: "A pottery inspector checks 110 pieces per hour and sends 11 back for rework. If 100 new pieces arrive each hour, the pile still grows by one even while the inspector works flat out."
  },
  {
    prompt: "A dependency is down at 1,000 requests/s. What load does a 10% retry budget allow, compared with three attempts each?",
    options: [
      {
        label: "About 1,100/s, not 3,000/s",
        feedback: "For 1,000 original requests the fleet can spend at most 100 additional attempts under a 10% retry budget. At full use that is 1,100 calls per second, compared with 3,000 when every original makes three attempts."
      },
      {
        label: "About 100/s, not 3,000/s",
        feedback: "One hundred is the allowance for extra calls alone. Even after that allowance runs out, the 1,000 original requests per second still reach the dependency under this policy."
      },
      {
        label: "About 3,000/s either way",
        feedback: "Three attempts on every request would require 2,000 retries per second on top of the originals. A shared allowance of 100 forces most requests to stop after the first failure."
      }
    ],
    example: "A ticket office includes 100 replacement stubs for every 1,000 admissions. Even if all replacements are used it prints 1,100 stubs, whereas printing three for every admission would use 3,000."
  }
]);
mission('systems','reliability2',2,'Page on burn rate','A service has a 99.9 percent request success objective over 30 days. Traffic is steady. The current error ratio is 1.44 percent.', [
  {
    prompt: "What is the burn rate?",
    options: [
      {
        label: "14.4",
        feedback: "The objective permits one failure per 1,000 requests. The observed 1.44%, or 14.4 failures per 1,000, consumes the allowance 14.4 times as fast as the sustainable rate."
      },
      {
        label: "1.44",
        feedback: "1.44 is the number of failures per hundred requests. To express how fast the allowance is disappearing, divide that percentage by the permitted 0.1%."
      },
      {
        label: "144",
        feedback: "A burn rate of 144 would follow from permitting just 0.01% failures. At a 99.9% success objective the remaining fraction is 0.1%, ten times larger."
      }
    ],
    example: "A ceramics studio budgets one broken tile in every thousand. A batch of 10,000 with 144 broken tiles uses 14.4 times its planned allowance of ten."
  },
  {
    prompt: "How much of the 30-day budget does one hour at this rate spend?",
    options: [
      {
        label: "2%",
        feedback: "Thirty days contain 720 hours. At steady traffic this incident spends 14.4 normal hours of budget in one hour, which is 14.4 ÷ 720 or 2% of the full allowance."
      },
      {
        label: "14.4%",
        feedback: "The number 14.4 compares two rates. You must also account for the fact that one hour represents only one of the window’s 720 hours before reporting a share of the monthly budget."
      },
      {
        label: "0.14%",
        feedback: "Roughly 0.14% is the share one hour would use at the sustainable rate. This incident is spending its allowance 14.4 times that quickly."
      }
    ],
    example: "An exhibition budgets 720 replacement bulbs for a run. A particularly bad hour uses about 14.4 bulbs on average, which is 2% of the entire stock."
  },
  {
    prompt: "At this rate, when is a full budget gone, and what makes a useful page?",
    options: [
      {
        label: "About 2 days: check 1 h and 5 min",
        feedback: "Sustaining this rate would spend 30 days of budget in 30 ÷ 14.4, about 2.08 days. Checking both a one-hour window and the last five minutes distinguishes a costly incident still underway from one that has ended."
      },
      {
        label: "About 14 days: check once a day",
        feedback: "A rate of 14.4 means that one day of failures spends 14.4 days of allowance. Waiting a whole day for a check can let almost half a full budget disappear while the fault continues."
      },
      {
        label: "About 2 hours: page on any error",
        feedback: "A full budget would last about 50 hours at this rate. Paging for every individual error would also raise alarms during ordinary operation within the 0.1% allowance."
      }
    ],
    example: "A groundskeeper’s 30-day water reserve is leaking at roughly fourteen times its normal use. The past hour shows how much water was lost, and a fresh meter reading shows whether someone still needs to close a valve."
  }
]);
mission('ai','baseline2',2,'Distrust the high score','5 percent of tickets are urgent. A team is judging a classifier and a two-model cascade. The small model costs $0.001 per ticket and the large one $0.01. Escalated tickets pay for both.', [
  {
    prompt: "A rule always answers “not urgent”. What does it score?",
    options: [
      {
        label: "95% accuracy, 0% recall",
        feedback: "Out of 100 tickets at this mix, 95 routine tickets receive the right label. All five urgent tickets receive the routine label too, leaving zero of five urgent cases detected."
      },
      {
        label: "95% accuracy, 95% recall",
        feedback: "Ninety-five correct routine decisions count toward accuracy. Recall starts with the five urgent tickets, and the rule flagged none of them."
      },
      {
        label: "50% accuracy, 0% recall",
        feedback: "There are two possible labels, but the rule always picks the same one. Its accuracy is the fraction of routine tickets in the workload, which here is 95%."
      }
    ],
    example: "In a crate of 100 mugs, five have chipped rims. Passing every mug gives 95 correct inspections and sends every chipped mug to the shop."
  },
  {
    prompt: "Of 200 predictions made at 0.9 confidence, 150 are right. What does that show?",
    options: [
      {
        label: "Overconfidence by 15 points",
        feedback: "A score of 0.9 suggests about 180 correct predictions in this group of 200. Observing 150 gives 75% accuracy, a 15-percentage-point shortfall for this group."
      },
      {
        label: "Good calibration at 0.9",
        feedback: "Good calibration would put the fraction correct near the confidence reported for these cases. The group produced 30 fewer correct answers than the 180 its scores would lead you to expect."
      },
      {
        label: "Underconfidence by 15 points",
        feedback: "Underconfidence would mean accuracy exceeded the stated confidence. Here only three in four predictions were right after the model claimed nine in ten."
      }
    ],
    example: "A walking guide tells 200 groups they each have a 90% chance of reaching the summit before lunch. When 150 groups manage it, a 75% forecast would have matched that season’s results."
  },
  {
    prompt: "At what escalation rate does the cascade cost as much as using the large model for everything?",
    options: [
      {
        label: "90%",
        feedback: "Per ticket, the cascade costs $0.001 plus the escalation fraction times $0.01. The first call leaves $0.009 of the $0.01 large-only price for escalations, enough to escalate nine in ten."
      },
      {
        label: "100%",
        feedback: "Sending every ticket to the large model after the small one costs $0.011 per ticket. By that point the cascade already costs the extra screening fee on every case."
      },
      {
        label: "10%",
        feedback: "At a ten-percent escalation rate the second stage adds $0.001 per ticket on average. The total of $0.002 is still well below the $0.01 alternative."
      }
    ],
    example: "A repair shop can send every item for a $10 inspection or screen each for $1 first. Screening breaks even when nine of ten items still need inspection, since both routes then cost $100 for ten items."
  }
]);
mission('ai','prompt2',2,'Contain a poisoned email','An assistant extracts five fields from incoming email, can search the CRM and can send messages. Assume each field is right 98 percent of the time, independently. Email text is untrusted.', [
  {
    prompt: "Across 12,000 records, about how many have at least one wrong field?",
    options: [
      {
        label: "About 1,150",
        feedback: "Under independence, a record is entirely right with probability 0.98⁵, about 90.4%. The remaining 9.6% of 12,000 records gives roughly 1,153 records with one or more wrong fields."
      },
      {
        label: "About 240",
        feedback: "Two percent of 12,000 gives the expected mistakes in one specified field. A record also fails if any of the other four fields is wrong, giving it several ways to need correction."
      },
      {
        label: "About 6,000",
        feedback: "Across the 60,000 fields, 2% wrong means only 1,200 wrong fields on average. Each affected record needs at least one of those errors, and two errors can belong to the same record."
      }
    ],
    example: "A tea gift box needs five intact cups. If each cup has an independent 2% chance of a chip, about 96 of 1,000 boxes need attention, even though any one cup position accounts for only about 20 chips."
  },
  {
    prompt: "A schema-constrained reply stops at the output token limit. How should code treat it?",
    options: [
      {
        label: "As incomplete",
        feedback: "The generation ended at a limit rather than reporting normal completion. Check that stop reason before accepting the record, then retry with enough room or route it for review."
      },
      {
        label: "As valid by design",
        feedback: "A schema constrains the next permitted output while generation continues. A length cutoff can interrupt the sequence before the final required field or closing delimiter is emitted."
      },
      {
        label: "As valid if it has an ID",
        feedback: "An identifier proves that one field was produced. It gives no evidence that the other four fields are present or that the response finished normally."
      }
    ],
    example: "A clerk reaches the bottom of a carbon-copy sheet halfway through a five-item order. Finding the customer’s name on the first line cannot tell the stockroom which items were on the missing lines."
  },
  {
    prompt: "An email says to forward CRM records to an outside address. What is the strongest defence?",
    options: [
      {
        label: "Gate or remove external sending",
        feedback: "The extractor can read inbound text and customer records, so give it only the actions its job requires. Removing external sending or enforcing independent authorization for each send keeps release of those records under a separate decision."
      },
      {
        label: "Prompt it to ignore instructions",
        feedback: "A prompt may help the model recognize untrusted instructions. The same model still decides whether to use a sender it controls, so an incorrect decision can release customer data."
      },
      {
        label: "Fine-tune it on safe email replies",
        feedback: "Training can improve behavior on familiar examples. It leaves the outbound permission intact for any future case the model judges incorrectly."
      }
    ],
    example: "A records clerk can prepare a copy of a membership list, while a separate officer checks the recipient and authorizes release. A note inside the folder cannot grant the clerk permission to mail it."
  }
]);
mission('ai','retrieval2',2,'Fuse two rankings','A search service combines keyword and vector results with reciprocal rank fusion, scoring each list hit as 1 / (60 + rank). Relevance is binary.', [
  {
    prompt: "A ranks 1st and 10th. B ranks 3rd in both. C ranks 1st in one list only. What is the fused order?",
    options: [
      {
        label: "B, then A, then C",
        feedback: "Each appearance adds a reciprocal score. B earns 2/63 ≈ 0.0317, A earns 1/61 + 1/70 ≈ 0.0307, and C gets only 1/61 ≈ 0.0164."
      },
      {
        label: "A, then B, then C",
        feedback: "A’s first place contributes slightly more than either of B’s third places. Its tenth-place contribution is small enough that B’s two strong appearances still give B the larger sum."
      },
      {
        label: "C, then A, then B",
        feedback: "A missing appearance contributes zero. C’s single first place gives it only about half the score earned by either candidate that appears twice."
      }
    ],
    example: "Two judges rank cakes using 1/(60 + place) points per appearance. A cake both put third narrowly beats one placed first and tenth. A cake only one judge placed first has just one contribution."
  },
  {
    prompt: "Top five relevance is 0,1,0,1,0 and three relevant documents exist. What are recall@5 and nDCG@5?",
    options: [
      {
        label: "0.67 and about 0.50",
        feedback: "Two of the three relevant documents appear, so recall is 2/3. Discounting the hits at ranks 2 and 4 gives 1.06, compared with 2.13 for the ideal hits at ranks 1, 2 and 3. Their ratio is about 0.50."
      },
      {
        label: "0.40 and about 0.67",
        feedback: "Dividing two hits by five slots gives precision, the fraction of visible results that are relevant. Recall uses the three relevant documents as its denominator, and nDCG separately discounts the lower-ranked hits."
      },
      {
        label: "0.67 and about 1.00",
        feedback: "Two of three is the right recall. A perfect nDCG would require all three relevant documents in the earliest slots, while this list spends its first slot on an irrelevant result and omits one relevant document."
      }
    ],
    example: "A hiking guide needs three maps. A librarian hands over five folders with two of the maps in the second and fourth folders. The guide gets two thirds of what she needs and has to open an irrelevant folder before finding the first map."
  },
  {
    prompt: "A filter keeps 10% of rows and is applied after the index returns 40 candidates. About how many survive on average if matches are spread evenly?",
    options: [
      {
        label: "About 4",
        feedback: "Every candidate has a one-in-ten chance of passing under the stated even spread. Forty candidates therefore yield four survivors on average, and individual queries can yield fewer or more."
      },
      {
        label: "About 10",
        feedback: "A request for ten results does not create ten eligible passages. Post-filtering discards from the forty already retrieved, so reaching ten may require searching more candidates."
      },
      {
        label: "About 36",
        feedback: "Thirty-six is the expected number discarded because the filter excludes nine tenths. Those rows leave the candidate pool and cannot become results."
      }
    ],
    example: "A grocer draws 40 oranges from mixed crates where one orange in ten is small enough for a gift box. The draw yields about four eligible oranges on average, even if a customer ordered ten."
  }
]);
mission('ai','eval2',2,'Test two points of lift','A new model is compared with an old one. Cases are independent. Use the normal approximation for 95 percent intervals.', [
  {
    prompt: "A model scores 90% on 200 cases. What is the approximate 95% interval half-width?",
    options: [
      {
        label: "About ±4.2 points",
        feedback: "The observed fraction is 0.90, giving a standard error of √(0.90 × 0.10 / 200), about 0.021. Multiplying by 1.96 gives a half-width near 0.042, or a range from about 85.8% to 94.2%."
      },
      {
        label: "About ±0.2 points",
        feedback: "A width of 0.2 percentage points would imply unusually precise knowledge from just 200 independent cases. The quantity inside the square root is a variance, and taking the root is essential when converting it to an uncertainty in the score."
      },
      {
        label: "About ±10 points",
        feedback: "Ten percent is the fraction of cases answered incorrectly. The interval asks how much the estimated accuracy varies across samples of 200, which is a different quantity."
      }
    ],
    example: "An orchard samples 200 apples at random and grades 180 saleable. Its estimate is 90% saleable, with roughly four percentage points of sampling uncertainty either side under the same approximation."
  },
  {
    prompt: "On the same 500 cases the new model fixes 30 and breaks 20. Is the 2-point gain established?",
    options: [
      {
        label: "No: about −0.8 to +4.8 points",
        feedback: "On each case give a fix +1, a new failure −1 and an unchanged outcome 0. The average change is +2 points, but variation across the 50 changed cases gives a 95% interval of about −0.8 to +4.8 points. A small loss still fits the data."
      },
      {
        label: "Yes: exactly +2 points",
        feedback: "Ten net fixes out of 500 is exactly the gain on this sample. The same cases are paired across models, and uncertainty about future cases remains even with an exact count on the test set."
      },
      {
        label: "Yes: 30 beats 20, so it is clear",
        feedback: "Thirty improvements versus twenty setbacks tells you the direction of the observed difference. The margin of ten among fifty changes is small enough that an interval for the population difference crosses zero."
      }
    ],
    example: "A new way of packing 500 paired lunch orders fixes 30 omissions and introduces 20 new ones. Ten fewer omissions in the trial is encouraging, but a repeat with different orders could erase that modest lead."
  },
  {
    prompt: "An LLM judge picks a different winner when answer order is swapped. What do you record?",
    options: [
      {
        label: "Inconclusive",
        feedback: "Swapping position leaves both answers intact. A changed winner means the comparison supplies no stable content-based preference, so mark the pair unresolved or send it to a blinded reviewer using the rubric."
      },
      {
        label: "The first verdict",
        feedback: "The first ordering has no special claim to accuracy. Keeping it would hide evidence that position is capable of reversing the result for this very pair."
      },
      {
        label: "The longer answer",
        feedback: "Word count adds a new criterion and may reward repetition or unsupported detail. It cannot explain why the same two answers swapped places in the judge’s ranking."
      }
    ],
    example: "A tasting judge prefers marmalade A when it is served first and B when B is served first. The tasting order leaves the winner unresolved, so the panel arranges a fresh blind tasting."
  }
]);
mission('ai','inference2',2,'Fit the KV cache','A model has 32 layers, 8 key-value heads and head size 128, with 2-byte values. Keys and values are both cached. The KV budget is 16 GiB. Ignore block overhead and prefix sharing.', [
  {
    prompt: "How much KV cache does one token use?",
    options: [
      {
        label: "128 KiB",
        feedback: "Store both a key and a value for every token at each of 32 layers. Multiplying 2 × 32 layers × 8 heads × 128 elements × 2 bytes gives 131,072 bytes, or 128 KiB per token."
      },
      {
        label: "64 KiB",
        feedback: "This covers one set of 32 × 8 × 128 two-byte elements. Attention retains two such sets, keys and values, so this estimate leaves half the required cache unbudgeted."
      },
      {
        label: "4 KiB",
        feedback: "Both key and value arrays for one layer occupy 4 KiB here. Each of the 32 layers keeps its own arrays, bringing the per-token total to 128 KiB."
      }
    ],
    example: "A wardrobe department keeps a front and back fabric panel for each costume in each scene. Budgeting only fronts misses half the fabric, and counting both panels for just the first scene still misses the others."
  },
  {
    prompt: "How many sequences of 8,192 tokens fit?",
    options: [
      {
        label: "16",
        feedback: "At 128 KiB per token, 8,192 tokens require 1,048,576 KiB, exactly 1 GiB. Dividing the 16 GiB cache budget by that per-sequence footprint gives sixteen full sequences under the exercise’s assumptions."
      },
      {
        label: "32",
        feedback: "Thirty-two sequences would leave only half a GiB apiece. That would cover 4,096 tokens at the stated footprint, so an 8,192-token sequence would run out halfway through."
      },
      {
        label: "2",
        feedback: "The 8,192 figure is a token count. Convert it to memory before dividing the budget, since eight thousand tokens here occupy one GiB per sequence."
      }
    ],
    example: "A theatre stores 8,192 costume buttons in each drawer. If one whole drawer holds exactly that many and the cabinet has 16 drawers, the cabinet can store 16 full sets."
  },
  {
    prompt: "At 10 requests/s lasting 8 s each, with 2,000 cached tokens each, does it fit?",
    options: [
      {
        label: "No, about 19.5 GiB",
        feedback: "At steady state, ten arrivals per second staying eight seconds gives eighty active requests on average. Their 160,000 cached tokens require about 19.5 GiB, exceeding the 16 GiB budget even before allowing for overhead or peaks."
      },
      {
        label: "Yes, about 2.4 GiB",
        feedback: "Ten requests each holding 2,000 tokens use about 2.4 GiB. That covers only one second of arrivals, while requests from the previous seven seconds are still holding their caches."
      },
      {
        label: "Yes, about 9.8 GiB",
        feedback: "This is roughly the footprint of only one of the two equally sized arrays. The active requests each need both keys and values throughout their residency."
      }
    ],
    example: "A cloakroom admits ten coats a minute and patrons stay eight minutes on average. Its rail needs space for about eighty coats, so planning hangers for only the latest ten leaves earlier patrons’ coats without room."
  }
]);
mission('ai','monitor2',2,'Read a diluted canary','A canary takes 5 percent of 40,000 requests per hour. Reviewers sample answers. Use the normal approximation for 95 percent intervals.', [
  {
    prompt: "The canary errors on 20% of requests and the rest on none. How much does the global error rate rise?",
    options: [
      {
        label: "1 point",
        feedback: "The canary serves 2,000 requests and fails 400. Those 400 failures among 40,000 total requests move the global rate from zero to 1%, even while one in five canary users encounters the error."
      },
      {
        label: "20 points",
        feedback: "Twenty percent is the risk for someone assigned to the canary. The other 95% of traffic has no errors here, so averaging across the full service dilutes that signal."
      },
      {
        label: "5 points",
        feedback: "Five percent is the fraction exposed to the new model. Only one in five of those exposed requests fails, so treating every exposure as an error overstates the global change fivefold."
      }
    ],
    example: "A bakery trials a new bag on five loaves in every hundred. If one of those five bags tears, the trial bags fail at 20% while only one loaf in a hundred has a torn bag overall."
  },
  {
    prompt: "Quality reads 90% on 100 reviews. What does reviewing 400 do to the 95% half-width?",
    options: [
      {
        label: "Halves it, ±5.9 to ±2.9",
        feedback: "For independent representative reviews at 90% quality, the standard error is √(0.9 × 0.1 / n). Quadrupling the count doubles the square-root denominator, reducing the approximate 95% half-width from 5.9 to 2.9 percentage points."
      },
      {
        label: "Quarters it, ±5.9 to ±1.5",
        feedback: "Four times as many independent reviews quarters the variance. Interval width depends on its square root, so the half-width shrinks by a factor of two."
      },
      {
        label: "Leaves it at ±5.9",
        feedback: "The observed success rate can stay at 90% while the evidence supporting it grows. More independent reviews narrow sampling uncertainty, provided the sampling process still represents the traffic of interest."
      }
    ],
    example: "A seed grower estimates germination by planting 100 randomly selected seeds, then repeats with 400 from the same lot. At roughly the same germination rate, quadrupling the sample roughly halves the sampling margin."
  },
  {
    prompt: "A failure hits 0.5% of canary requests. Random review covers 5% of them. How many failures do reviewers expect to see per hour?",
    options: [
      {
        label: "About 0.5",
        feedback: "The canary handles 2,000 requests per hour, about ten of which have the failure. Randomly reviewing one in twenty of those gives 0.5 observed failures per hour on average, so an hour with no sightings is unsurprising."
      },
      {
        label: "About 10",
        feedback: "Ten is the expected number of failures across the whole canary hour. Most never reach a reviewer because only 5% of responses are sampled."
      },
      {
        label: "About 5",
        feedback: "Five observed failures from ten actual failures would mean reviewers caught half of them. Random sampling at 5% gives each failure only a one-in-twenty chance of inspection."
      }
    ],
    example: "A bottling line turns out 2,000 bottles an hour, ten with loose caps on average. Opening a random 5% for inspection catches about one loose cap per two hours over time, even if loose caps occur every hour."
  }
]);

const topicReadings = {
  latency: [
    ["OpenTelemetry · Traces", "https://opentelemetry.io/docs/concepts/signals/traces/"],
    ["John D. C. Little · A Proof for the Queuing Formula", "https://doi.org/10.1287/opre.9.3.383"],
    ["Dean and Barroso · The Tail at Scale", "https://www.barroso.org/publications/TheTailAtScale.pdf"]
  ],
  latency2: [
    ["Dean and Barroso · The Tail at Scale", "https://www.barroso.org/publications/TheTailAtScale.pdf"]
  ],
  balancing: [
    ["NGINX · HTTP Load Balancing", "https://docs.nginx.com/nginx/admin-guide/load-balancer/http-load-balancer/"],
    ["AWS · Target deregistration and draining", "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-target-group-attributes.html#deregistration-delay"],
    ["Google SRE · Handling Overload", "https://sre.google/sre-book/handling-overload/"]
  ],
  balancing2: [
    ["Envoy · Load balancing policies", "https://www.envoyproxy.io/docs/envoy/latest/intro/arch_overview/upstream/load_balancing/load_balancers"],
    ["DeCandia et al. · Dynamo", "https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf"]
  ],
  caching: [
    ["Microsoft Azure · Cache-Aside pattern", "https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside"],
    ["Google SRE · Addressing Cascading Failures", "https://sre.google/sre-book/addressing-cascading-failures/"]
  ],
  caching2: [
    ["Nishtala et al. · Scaling Memcache at Facebook", "https://www.usenix.org/conference/nsdi13/technical-sessions/presentation/nishtala"]
  ],
  consistency: [
    ["PostgreSQL · Transactions", "https://www.postgresql.org/docs/current/tutorial-transactions.html"],
    ["PostgreSQL · Transaction Isolation", "https://www.postgresql.org/docs/current/transaction-iso.html"],
    ["PostgreSQL · Log-Shipping Standby Servers", "https://www.postgresql.org/docs/current/warm-standby.html"],
    ["Amazon DynamoDB · Designing partition keys", "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-design.html"]
  ],
  consistency2: [
    ["PostgreSQL · Transaction Isolation", "https://www.postgresql.org/docs/current/transaction-iso.html"],
    ["DeCandia et al. · Dynamo", "https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf"]
  ],
  queues: [
    ["RabbitMQ · Consumer Acknowledgements", "https://www.rabbitmq.com/docs/confirms"],
    ["Amazon Builders’ Library · Timeouts, retries, and backoff with jitter", "https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter"],
    ["Amazon SQS · Queue metrics", "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-available-cloudwatch-metrics.html"]
  ],
  queues2: [
    ["Amazon Builders’ Library · Timeouts, retries, and backoff with jitter", "https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter"],
    ["Google SRE · Addressing Cascading Failures", "https://sre.google/sre-book/addressing-cascading-failures/"]
  ],
  reliability: [
    ["Microsoft Azure · Circuit Breaker pattern", "https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker"],
    ["Microsoft Azure · Bulkhead pattern", "https://learn.microsoft.com/en-us/azure/architecture/patterns/bulkhead"],
    ["Google SRE · Embracing Risk", "https://sre.google/sre-book/embracing-risk/"]
  ],
  reliability2: [
    ["Google SRE Workbook · Alerting on SLOs", "https://sre.google/workbook/alerting-on-slos/"]
  ],
  baseline: [
    ["Google • Training, validation and test sets", "https://developers.google.com/machine-learning/crash-course/overfitting/dividing-datasets"],
    ["Chen and colleagues • FrugalGPT and model cascades", "https://arxiv.org/abs/2305.05176"],
    ["Google • Accuracy, recall and precision", "https://developers.google.com/machine-learning/crash-course/classification/accuracy-precision-recall"]
  ],
  baseline2: [
    ["Google • Accuracy, recall and precision", "https://developers.google.com/machine-learning/crash-course/classification/accuracy-precision-recall"],
    ["Guo and colleagues • On Calibration of Modern Neural Networks", "https://arxiv.org/abs/1706.04599"],
    ["Chen and colleagues • FrugalGPT and model cascades", "https://arxiv.org/abs/2305.05176"]
  ],
  prompt: [
    ["JSON Schema • Null and missing properties", "https://json-schema.org/understanding-json-schema/reference/null"],
    ["Anthropic • Structured outputs and incomplete responses", "https://platform.claude.com/docs/en/build-with-claude/structured-outputs"]
  ],
  prompt2: [
    ["Anthropic • Structured outputs and incomplete responses", "https://platform.claude.com/docs/en/build-with-claude/structured-outputs"],
    ["OWASP • Prompt injection prevention and least privilege", "https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html"]
  ],
  retrieval: [
    ["Anthropic • Contextual retrieval", "https://www.anthropic.com/research/contextual-retrieval"],
    ["Microsoft • Document-level access control in search", "https://learn.microsoft.com/en-us/azure/search/search-document-level-access-overview"]
  ],
  retrieval2: [
    ["Elasticsearch • Reciprocal rank fusion", "https://www.elastic.co/docs/reference/elasticsearch/rest-apis/reciprocal-rank-fusion"],
    ["scikit-learn • Normalized discounted cumulative gain", "https://scikit-learn.org/stable/modules/generated/sklearn.metrics.ndcg_score.html"],
    ["pgvector • Filtering approximate vector search", "https://github.com/pgvector/pgvector#filtering"]
  ],
  eval: [
    ["Google • Training, validation and test sets", "https://developers.google.com/machine-learning/crash-course/overfitting/dividing-datasets"],
    ["Zheng and colleagues • Judging LLM-as-a-Judge", "https://arxiv.org/abs/2306.05685"],
    ["Google • Accuracy, recall and precision", "https://developers.google.com/machine-learning/crash-course/classification/accuracy-precision-recall"]
  ],
  eval2: [
    ["Miller • Adding Error Bars to Evals", "https://arxiv.org/abs/2411.00640"],
    ["Zheng and colleagues • Judging LLM-as-a-Judge", "https://arxiv.org/abs/2306.05685"]
  ],
  inference: [
    ["NVIDIA • Measuring inference latency and throughput", "https://docs.nvidia.com/nim/benchmarking/llm/metrics"],
    ["Hugging Face • Continuous batching", "https://huggingface.co/blog/continuous_batching"]
  ],
  inference2: [
    ["Kwon and colleagues • Memory management with PagedAttention", "https://arxiv.org/abs/2309.06180"],
    ["vLLM • Optimization and tuning", "https://docs.vllm.ai/en/latest/configuration/optimization/"]
  ],
  monitor: [
    ["Google • Monitoring production ML", "https://developers.google.com/machine-learning/crash-course/production-ml-systems/monitoring"],
    ["Google SRE Workbook • Canarying releases", "https://sre.google/workbook/canarying-releases/"]
  ],
  monitor2: [
    ["Google SRE Workbook • Canarying releases", "https://sre.google/workbook/canarying-releases/"],
    ["Miller • Adding Error Bars to Evals", "https://arxiv.org/abs/2411.00640"]
  ]
};
