// MMO game server missions for the Systems Design track. Player counts, sizes and timings are exercise assumptions.
TRACKS.systems.topics.push(['mmo','MMO game servers'],['mmo2','MMO game servers · Deep dive']);
topicReadings.mmo = [
  ["Gabriel Gambetta • Fast-Paced Multiplayer: client-server architecture", "https://www.gabrielgambetta.com/client-server-game-architecture.html"],
  ["Valve Developer Wiki • Source Multiplayer Networking", "https://developer.valvesoftware.com/wiki/Source_Multiplayer_Networking"],
  ["Glenn Fiedler • Snapshot interpolation", "https://gafferongames.com/post/snapshot_interpolation/"]
];
topicReadings.mmo2 = [
  ["Valve Developer Wiki • Source Multiplayer Networking", "https://developer.valvesoftware.com/wiki/Source_Multiplayer_Networking"],
  ["Gabriel Gambetta • Fast-Paced Multiplayer: client-server architecture", "https://www.gabrielgambetta.com/client-server-game-architecture.html"]
];

mission('systems','mmo',0,'Run the world tick','Players connect to a game server that simulates one shared world. It works in fixed steps called ticks: each tick it reads player inputs, advances the simulation and sends updates to clients. This server runs at 20 ticks per second. A player’s round trip to the server takes about 100 ms.', [
  {
    prompt: "A client sends “my arrow hit the dragon for 500 damage.” How should the server treat it?",
    options: [
      {
        label: "As an input to check, computing the hit itself",
        feedback: "In an authoritative server, clients send intentions such as “fired at the dragon” and the server works out the result. A modified client can claim anything, so trusting its outcomes invites cheating."
      },
      {
        label: "Apply it, because the client saw the hit",
        feedback: "Anyone can send that message from a modified client, with any damage figure. Applying client results directly turns every player’s computer into a referee they control."
      },
      {
        label: "Ignore client messages during combat",
        feedback: "Without client messages the server has no idea what players are doing. The fix is to validate inputs, not to stop receiving them."
      }
    ],
    example: "In a board game played by post, players mail their moves and the organiser updates the board. Nobody gets to mail in “I won the battle.”"
  },
  {
    prompt: "At 20 ticks per second, how long does the server have to finish each tick?",
    options: [
      {
        label: "50 ms",
        feedback: "One second divided by 20 ticks leaves 50 ms each. Reading inputs, simulating and sending updates must all fit inside it, or the next tick starts late and the world stutters."
      },
      {
        label: "20 ms",
        feedback: "A 20 ms budget would match 50 ticks per second. The tick rate counts ticks per second, so the budget is its reciprocal."
      },
      {
        label: "1 second",
        feedback: "The whole second is shared by all 20 ticks. Spending a full second on one tick would drop the server to one update per second."
      }
    ],
    example: "A bus route promises 20 departures an hour, one every 3 minutes. If boarding takes 4 minutes, every later bus leaves late."
  },
  {
    prompt: "With a 100 ms round trip, how can a player’s own movement feel instant?",
    options: [
      {
        label: "Predict locally, then reconcile with the server",
        feedback: "The client moves the character as soon as a key is pressed and keeps a record of its inputs. When the server’s authoritative position arrives, the client corrects any difference and replays the inputs it has not yet confirmed."
      },
      {
        label: "Make the client authoritative for movement",
        feedback: "Trusting the client’s position lets a modified client teleport or move at impossible speeds. Prediction gives the same instant feel while the server keeps the final say."
      },
      {
        label: "Raise the tick rate to 100 per second",
        feedback: "A 10 ms tick shortens the server’s step but leaves the 100 ms network round trip untouched. The player would still wait for a reply before seeing their move."
      }
    ],
    example: "A waiter writes your order and tells you “coming right up” before the kitchen confirms. If the dish is sold out, they come back and correct it."
  }
]);

mission('systems','mmo',1,'Split the map','The world map is divided into zones, each simulated by one server process. A player who crosses a border is handed to the neighbouring zone’s server. With interest management, each player receives updates only about entities in their area of interest, such as within 100 metres. The cluster has 10 zone servers and 5,000 players online.', [
  {
    prompt: "The average is 500 players per server, but a festival draws 1,800 players into one zone. What do you expect?",
    options: [
      {
        label: "The festival zone lags while other servers sit idle",
        feedback: "Each zone is simulated by a single process, so spare capacity on other servers cannot help it. Averages hide hotspots in a spatially sharded world."
      },
      {
        label: "The cluster spreads the load automatically",
        feedback: "The map split fixes which server owns which players. Without dynamic splitting or migration, nothing moves the festival crowd’s work elsewhere."
      },
      {
        label: "Every zone slows down equally",
        feedback: "Zones run independently. Players in quiet regions keep their normal tick rate while only the crowded zone falls behind."
      }
    ],
    example: "A town has ten post offices and the average queue is short. On the day a famous stamp goes on sale at one branch, that queue stretches round the block while the others are empty."
  },
  {
    prompt: "Which change most reduces each player’s update traffic in a crowded zone?",
    options: [
      {
        label: "Send only entities inside each player’s area of interest",
        feedback: "Players cannot see or affect distant entities, so their updates add cost without value. Filtering by area of interest cuts traffic and serialisation work to what matters to each player."
      },
      {
        label: "Raise the tick rate",
        feedback: "More ticks per second send more updates, not fewer. That increases traffic in exactly the zone that is already struggling."
      },
      {
        label: "Compress chat messages",
        feedback: "Chat is a small share of game traffic. Position and state updates for nearby entities make up the bulk, and they are sent every tick."
      }
    ],
    example: "A stadium announcer reads results to the whole crowd. A good radio station sends each listener only the scores of the teams they follow."
  },
  {
    prompt: "A player stands on a zone border fighting monsters on both sides. What does a robust design need?",
    options: [
      {
        label: "Neighbouring zones share entities near the border",
        feedback: "Each zone keeps read-only copies of entities in a strip just across its border. Players near the edge can see and target both sides while each entity still has one owning server."
      },
      {
        label: "Hand the player back and forth on every step",
        feedback: "Repeated handoffs move the player’s state between servers many times a second. A buffer zone or delay before handing off prevents this thrashing."
      },
      {
        label: "Stop monsters from crossing borders",
        feedback: "Pinning monsters to their zone does not let the player see or hit the ones just across the line. The visibility problem remains."
      }
    ],
    example: "Two neighbouring shops share a window, so each can see customers queuing on the other side. Each shop still only rings up its own sales."
  }
]);

mission('systems','mmo',2,'Size the city shard','A city zone holds 200 players who can all see each other. The server sends 20 updates per second. Each update describes one other player in 40 bytes. Ignore packet headers and compression.', [
  {
    prompt: "How much update data does each client receive per second?",
    options: [
      {
        label: "About 159 KB/s",
        feedback: "Each client hears about the 199 other players: 199 × 40 bytes = 7,960 bytes per update, and 20 updates a second gives 159,200 bytes, about 159 KB/s or 1.3 Mbit/s."
      },
      {
        label: "About 8 KB/s",
        feedback: "8 KB is the size of one update, 199 × 40 bytes. The server sends 20 of those every second."
      },
      {
        label: "About 32 MB/s",
        feedback: "32 MB/s is the server’s total outbound traffic, 159 KB/s sent to each of 200 clients. One client receives a two-hundredth of it."
      }
    ],
    example: "A newsletter lists 199 neighbours in 40 characters each and arrives 20 times a minute. Each reader gets about 159,000 characters a minute."
  },
  {
    prompt: "The crowd grows to 400 players, all still in view. What happens to the server’s outbound traffic?",
    options: [
      {
        label: "It roughly quadruples",
        feedback: "Every player hears about every other player, so traffic grows with n × (n − 1). 400 × 399 × 40 × 20 ≈ 128 MB/s against about 32 MB/s before. Capping each player’s area of interest at a fixed number of neighbours makes growth roughly linear again."
      },
      {
        label: "It roughly doubles",
        feedback: "There are twice as many recipients, and each one hears about twice as many players. The two factors multiply."
      },
      {
        label: "It stays about the same",
        feedback: "The tick rate is unchanged, but each tick now carries far more data to far more players. Bandwidth follows the content of the updates, not just how often they are sent."
      }
    ],
    example: "At a party where everyone shakes hands with everyone, doubling the guests from 20 to 40 raises the handshakes from 190 to 780."
  },
  {
    prompt: "Positions are saved in batches every 30 seconds. Two players trade a rare sword. How should the trade be saved?",
    options: [
      {
        label: "Commit both inventories in one transaction right away",
        feedback: "A single atomic write moves the sword from one inventory to the other or does nothing. No crash can leave both players holding it or neither."
      },
      {
        label: "Include it in the next 30-second batch",
        feedback: "If a server crashes before the batch, the trade is lost. If the two players are saved by different servers at different moments, a crash between saves can duplicate the sword, a classic exploit."
      },
      {
        label: "Save each player’s side immediately in two writes",
        feedback: "A crash between the two writes leaves the sword in both inventories or in neither. Each write is durable, but the trade as a whole is not."
      }
    ],
    example: "A bank transfer debits one account and credits another as a single step. It never posts the credit today and the debit next week."
  }
]);

mission('systems','mmo2',2,'Survive the world boss','2,000 players gather in one cell to fight a world boss. Profiling shows simulation (combat, movement and monster AI) takes 120 ms per tick against a 50 ms budget at 20 ticks per second. Network sends stay within budget. Options include splitting the cell between servers, running parallel copies (layers) of the area, or time dilation: slowing the game clock so each tick represents less game time.', [
  {
    prompt: "If the server simply runs ticks back to back as fast as it can, what do players see?",
    options: [
      {
        label: "About 8 updates per second instead of 20",
        feedback: "Each tick takes 120 ms, so the server completes about 1,000 ÷ 120 ≈ 8.3 ticks a second. Actions take effect late and movement looks jerky, even though the network is fine."
      },
      {
        label: "No change, since the network is within budget",
        feedback: "Updates can only be sent once a tick finishes. A slow simulation delays every update even when bandwidth is plentiful."
      },
      {
        label: "The server crashes immediately",
        feedback: "Running over budget slows the tick rate rather than stopping the process. The danger is a degraded, laggy fight, not an instant crash."
      }
    ],
    example: "A chess clock gives each move 5 seconds, but the player needs 12. The game continues, just with fewer moves per minute than planned."
  },
  {
    prompt: "Everyone must fight the same boss together. Which option keeps the fight consistent for all players?",
    options: [
      {
        label: "Time dilation, slowing the game clock to fit the budget",
        feedback: "The server still processes every action in order on one authoritative simulation. Everyone experiences the same slower fight, which stays fair and correct."
      },
      {
        label: "Split players into 4 layers",
        feedback: "Each layer runs its own copy of the boss, so players in different layers are no longer fighting together. That fixes load by breaking the shared event."
      },
      {
        label: "Split the cell along a line through the boss",
        feedback: "Almost every attack would target the boss across the boundary. The two servers would need to coordinate on nearly every action, adding latency and complexity without removing the shared work."
      }
    ],
    example: "When a choir is too large for the conductor to follow at full tempo, the song is sung more slowly. Splitting into two rooms keeps the tempo but means two different performances."
  },
  {
    prompt: "With time dilation, roughly what game speed lets each tick fit its 50 ms budget?",
    options: [
      {
        label: "About 42% of normal speed",
        feedback: "The simulation needs 120 ms of real time per tick of game time, against a 50 ms budget. Running at 50 ÷ 120 ≈ 42% speed lets the server keep a steady tick rate without falling further behind."
      },
      {
        label: "About 58% of normal speed",
        feedback: "58% is how much the clock slows, 1 − 50 ÷ 120. The game would then run at the remaining 42% of normal speed."
      },
      {
        label: "About 240% of normal speed",
        feedback: "120 ÷ 50 inverts the ratio. Speeding the game up would add more simulation work per second, not less."
      }
    ],
    example: "A film editor slows a 5-second clip so it fills 12 seconds of screen time. The clip plays at about 42% speed."
  }
]);
