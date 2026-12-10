// Mixture of experts missions for the AI Engineering track. Model sizes and workloads are exercise assumptions.
TRACKS.ai.topics.push(['moe','Mixture of experts'],['moe2','Mixture of experts · Deep dive']);
topicReadings.moe = [
  ["Hugging Face • Mixture of Experts Explained", "https://huggingface.co/blog/moe"],
  ["Shazeer and colleagues • Sparsely-Gated Mixture-of-Experts Layer", "https://arxiv.org/abs/1701.06538"],
  ["Fedus, Zoph and Shazeer • Switch Transformers", "https://arxiv.org/abs/2101.03961"],
  ["Jiang and colleagues • Mixtral of Experts", "https://arxiv.org/abs/2401.04088"]
];
topicReadings.moe2 = [
  ["Fedus, Zoph and Shazeer • Switch Transformers", "https://arxiv.org/abs/2101.03961"],
  ["Lepikhin and colleagues • GShard: expert capacity and parallelism", "https://arxiv.org/abs/2006.16668"],
  ["Hugging Face • Mixture of Experts Explained", "https://huggingface.co/blog/moe"]
];

mission('ai','moe',0,'Meet the experts','Each transformer layer has an attention block and a feed-forward block. A mixture-of-experts (MoE) layer replaces the single feed-forward block with several smaller networks called experts. A small router scores every token and sends it to its top-k experts, then blends their outputs. Your model has 8 experts per layer and uses top-2 routing.', [
  {
    prompt: "A 10-token sentence reaches one MoE layer. How is the work assigned?",
    options: [
      {
        label: "Each token goes to its own top 2 experts",
        feedback: "The router decides per token. “The” and “invoice” in the same sentence can land on different expert pairs, so all 8 experts may see some of the sentence while each token runs through only two."
      },
      {
        label: "The whole sentence goes to the 2 best experts",
        feedback: "The router scores tokens, not requests. Choosing one expert pair per sentence would force every word through the same specialists whatever its role."
      },
      {
        label: "All 8 experts process every token and average",
        feedback: "Running every expert on every token is a dense ensemble. It costs eight times the feed-forward compute, which is exactly what sparse routing avoids."
      }
    ],
    example: "A hospital triage nurse sends each patient to the two most relevant specialists. Patients arriving on the same bus can see different doctors."
  },
  {
    prompt: "Each expert holds 1 billion parameters. How many expert parameters does one token use in this layer?",
    options: [
      {
        label: "2 billion",
        feedback: "Top-2 routing runs two experts per token, so 2 of the 8 billion expert parameters do work for it. That is the model’s active parameter count for this layer, about a quarter of the total."
      },
      {
        label: "8 billion",
        feedback: "All 8 billion parameters belong to the layer, but six experts sit idle for this token. Total and active parameters are different numbers in an MoE."
      },
      {
        label: "1 billion",
        feedback: "One billion would match top-1 routing. With top-2 the router combines the outputs of two experts, so two experts’ parameters are used."
      }
    ],
    example: "A library holds 8 shelves of cookbooks, but tonight’s dinner uses recipes from just 2 of them. The other 6 shelves still take up space."
  },
  {
    prompt: "Compared with a dense layer as large as all 8 experts together, what does this MoE layer save?",
    options: [
      {
        label: "Compute per token, but not weight memory",
        feedback: "Only two experts run, so each token costs about a quarter of the dense feed-forward compute. Any token might pick any expert, so all 8 experts must stay loaded and the weights still take full memory."
      },
      {
        label: "Weight memory, since idle experts can be unloaded",
        feedback: "The next token may need the expert you just unloaded. Swapping experts in from slower storage on demand would add far more latency than the compute saves."
      },
      {
        label: "Compute and memory equally",
        feedback: "Sparsity reduces the work done per token, not the parameters that must be stored. An MoE trades extra memory for cheaper tokens."
      }
    ],
    example: "A restaurant with eight specialist chefs pays all eight to be on shift even though each dish only needs two of them. Cooking time per dish drops, but the staff roster does not."
  }
]);

mission('ai','moe',1,'Balance the router','A team is training an MoE with 8 experts and top-2 routing. After a few thousand steps, two experts receive 70 percent of the routed tokens. Each expert has a capacity, the most tokens it accepts per batch: capacity factor × (tokens × k ÷ experts). Tokens past capacity overflow and skip that expert through the residual connection.', [
  {
    prompt: "Why does this imbalance tend to get worse if left alone?",
    options: [
      {
        label: "Favoured experts improve, so the router favours them more",
        feedback: "Experts that get more tokens get more gradient updates and become better. The router learns to send them even more traffic. This feedback loop is called routing collapse."
      },
      {
        label: "The quiet experts have overfit",
        feedback: "Experts that receive few tokens are undertrained, not overfit. Their weak outputs are a consequence of the imbalance rather than its cause."
      },
      {
        label: "Top-2 routing splits tokens unevenly by design",
        feedback: "Top-k routing can balance well. It needs a training signal that rewards spreading tokens out, and without one it drifts toward a few experts."
      }
    ],
    example: "A new café gets a few more customers than the one next door, so it can afford better beans, which brings more customers. Without intervention one café ends up with the whole street."
  },
  {
    prompt: "Which change most directly counters this?",
    options: [
      {
        label: "Add an auxiliary load-balancing loss",
        feedback: "The auxiliary loss penalises the router when the share of tokens and router probability concentrate on a few experts. A small weight on it keeps traffic spread without overriding the main objective."
      },
      {
        label: "Double the number of experts to 16",
        feedback: "More experts give the router more choices but no reason to use them. The same feedback loop can still collapse traffic onto a few, leaving even more experts idle."
      },
      {
        label: "Switch the router to top-1",
        feedback: "Top-1 routing halves expert compute, but it still needs a balancing signal. Switch Transformers use top-1 and still rely on an auxiliary balancing loss."
      }
    ],
    example: "A ride-hailing app gives small bonuses for trips in quiet districts. Drivers still chase fares, but the bonus stops every car piling into one neighbourhood."
  },
  {
    prompt: "A batch has 4,096 tokens, with 8 experts, top-2 and a capacity factor of 1.25. What is each expert’s capacity?",
    options: [
      {
        label: "1,280 tokens",
        feedback: "Top-2 creates 4,096 × 2 = 8,192 token-to-expert assignments. Split across 8 experts that is 1,024 each, and the 1.25 factor leaves 25 percent slack, so each expert accepts 1,280."
      },
      {
        label: "640 tokens",
        feedback: "640 is 4,096 ÷ 8 × 1.25, which counts each token once. Under top-2 every token is sent to two experts, so assignments double before they are shared out."
      },
      {
        label: "1,024 tokens",
        feedback: "1,024 is the perfectly balanced share with no slack. The capacity factor raises the limit above that share so small fluctuations do not cause overflow."
      }
    ],
    example: "A caterer expects 160 guests to choose 2 dishes each from 8 stations, about 40 plates per station. Planning 25 percent extra means preparing 50 plates at each station."
  }
]);

mission('ai','moe',2,'Serve a sparse model','You must serve an MoE with 47 billion total parameters and about 13 billion active per token (top-2 of 8 experts per layer, with attention and embeddings shared). Weights are stored in bf16, 2 bytes each. Each GPU has 80 GB of memory. Use about 2 FLOPs per active parameter per token.', [
  {
    prompt: "How much memory do the weights alone need?",
    options: [
      {
        label: "About 94 GB, more than one GPU",
        feedback: "Every expert must be resident, so memory follows total parameters: 47 billion × 2 bytes ≈ 94 GB. That is over the 80 GB on one GPU before any KV cache, so the model must be split across GPUs or quantised."
      },
      {
        label: "About 26 GB, since only 13B are active",
        feedback: "The 13 billion active parameters change from token to token. Weights for every expert must be loaded so the router can choose any of them."
      },
      {
        label: "About 188 GB",
        feedback: "188 GB assumes 4-byte float32 weights. In bf16 each parameter takes 2 bytes, which halves the figure."
      }
    ],
    example: "A toolbox must hold every tool you might reach for, even though each job uses two. You size the box by the full set, not by one job."
  },
  {
    prompt: "About how much compute does each generated token need, compared with a dense 47B model?",
    options: [
      {
        label: "About 26 GFLOPs, roughly 3.6× less",
        feedback: "Compute follows active parameters: 2 × 13 billion ≈ 26 GFLOPs per token. A dense 47B model needs about 94 GFLOPs, so the MoE does about 3.6× less arithmetic per token."
      },
      {
        label: "About 94 GFLOPs, the same as dense",
        feedback: "94 GFLOPs would be correct if every parameter took part. Idle experts do no arithmetic for this token."
      },
      {
        label: "About 13 GFLOPs",
        feedback: "13 GFLOPs counts one operation per parameter. Each weight takes part in a multiply and an add, so the usual estimate is two FLOPs per active parameter."
      }
    ],
    example: "A building has 47 lights, but a sensor only switches on the 13 in occupied rooms. The electricity bill tracks the lights that are on, not the number installed."
  },
  {
    prompt: "You place different experts on different GPUs (expert parallelism). What new cost appears at every MoE layer?",
    options: [
      {
        label: "An all-to-all exchange of tokens between GPUs",
        feedback: "Each token’s hidden state must travel to whichever GPUs hold its chosen experts and the results must come back. This all-to-all exchange happens at every MoE layer, so interconnect bandwidth and latency become central to serving speed."
      },
      {
        label: "Each GPU recomputes attention for every expert",
        feedback: "Attention runs once per token before routing and is shared by all experts. Expert placement does not multiply attention work."
      },
      {
        label: "Synchronising gradients after each request",
        feedback: "Gradient synchronisation is a training cost. Inference only runs the forward pass, so there are no gradients to exchange."
      }
    ],
    example: "A hospital spread across several buildings sends each patient by shuttle to their specialists and back. Shuttle traffic becomes a cost that a single-building clinic never had."
  }
]);

mission('ai','moe2',2,'Size the expert fleet','An MoE layer has 64 experts and uses top-2 routing. Experts are spread evenly over 8 GPUs, 8 per GPU. One decode step processes 512 tokens. The engine enforces capacity: assignments beyond an expert’s capacity are dropped, and the token continues through the residual connection. The capacity factor is 1.0.', [
  {
    prompt: "With perfectly balanced routing, how many token-expert assignments does each GPU handle per layer?",
    options: [
      {
        label: "128",
        feedback: "512 tokens × 2 experts = 1,024 assignments. Spread over 8 GPUs, each handles 128, which is 16 for each of its 8 experts."
      },
      {
        label: "64",
        feedback: "64 is 512 ÷ 8, which counts each token once. Top-2 sends every token to two experts, which doubles the assignments."
      },
      {
        label: "16",
        feedback: "16 is the balanced load for one expert, 1,024 ÷ 64. Each GPU hosts 8 experts, so it carries eight times that."
      }
    ],
    example: "512 diners each order 2 dishes, prepared at 64 stations across 8 kitchens. Each kitchen cooks 128 dishes, 16 per station."
  },
  {
    prompt: "One popular expert receives 3× its balanced share. What happens to its assignments?",
    options: [
      {
        label: "32 of its 48 are dropped",
        feedback: "The balanced share is 16, so the expert receives 48. With a capacity factor of 1.0 it accepts only 16. The other 32 tokens skip it, keep only their second expert’s output plus the residual, and quality can suffer."
      },
      {
        label: "All 48 are served on time",
        feedback: "This engine enforces capacity. Without a limit the hot expert’s GPU would have to do three times the work while the others wait at the end of the layer."
      },
      {
        label: "The whole batch retries the layer",
        feedback: "Dropping happens within the step rather than triggering a retry. Repeating the layer would route the same tokens to the same expert and overflow again."
      }
    ],
    example: "A food truck preps 16 portions of its special. When 48 people ask for it, 32 get only their side dish."
  },
  {
    prompt: "GPU 3 is consistently the slowest because it hosts two hot experts. Which fix targets the cause?",
    options: [
      {
        label: "Replicate or move the hot experts onto other GPUs",
        feedback: "The bottleneck is where the hot experts are placed. Copying them, or spreading them across GPUs and splitting their traffic, evens out per-GPU load so no single device holds up every layer."
      },
      {
        label: "Raise the capacity factor on every expert",
        feedback: "A larger capacity drops fewer tokens, but GPU 3 then processes even more of them. The straggler gets slower and every other GPU waits longer at each layer."
      },
      {
        label: "Add GPUs and spread experts evenly by count",
        feedback: "An even split by count ignores traffic. If the two hot experts still share a device, that device remains the bottleneck however many GPUs you add."
      }
    ],
    example: "A supermarket opens extra tills, but the queue stays long at the only till that sells lottery tickets. The fix is selling tickets at more tills."
  }
]);
