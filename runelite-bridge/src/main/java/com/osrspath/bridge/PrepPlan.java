package com.osrspath.bridge;

import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.Data;

/**
 * The preparation plan the app has already computed (protocol 6, part of the /prep-plan snapshot): the readiness percentage, for each
 * item the importance, the deadline, whether the supply is enough and what to do; "don't take now"; the recovery mode after death;
 * the weight and bag advice. The plugin decides none of this: it only draws it next to its own live item list
 * (the bag and bank are known to it instantly, to the app with an event delay). What is not in the plan is not drawn.
 */
@Data
public class PrepPlan
{
	static final int MAX_LINES = 48;
	static final int MAX_LATER = 12;
	static final int MAX_RECOVERY = 5;
	static final int MAX_BLOCKERS = 4;
	static final int MAX_WITHDRAWALS = 12;

	private String stepId;
	private Score score;
	private List<Line> lines;
	private List<String> later;
	private Recovery recovery;
	private String weight;
	private String slots;
	private List<String> blockers;
	private ActiveDetour activeDetour;
	private List<BankWithdrawal> bankWithdrawals;
	private RecommendedTransport recommendedTransport;
	/** The app's readiness verdict (2.62.0): the status and the next action; null from an older app. */
	private Readiness readiness;

	/** "Preparation needed" and "Bank: withdraw 13 Salmon — you already own it.": shown on the bank card and under the Advice tab. */
	@Data
	public static class Readiness
	{
		static final java.util.Set<String> STATUSES = java.util.Set.of("READY", "READY_CAUTIONS", "PREP_NEEDED", "NOT_MET", "UNKNOWN");
		private String status;
		private String headline;

		boolean valid()
		{
			return status != null && STATUSES.contains(status) && headline != null && !headline.isEmpty() && !ActiveTarget.tooLong(headline);
		}

		/** Worth saying: anything but a plain "Ready". */
		boolean worthSaying()
		{
			return valid() && !"READY".equals(status);
		}

		/** The words of the status, as the app shows them on its pill. */
		String label()
		{
			switch (status)
			{
				case "READY":
					return "Ready";
				case "READY_CAUTIONS":
					return "Ready with cautions";
				case "PREP_NEEDED":
					return "Preparation needed";
				case "NOT_MET":
					return "Requirements not met";
				default:
					return "Cannot assess yet";
			}
		}

		/** One line: the headline, with the status in front unless the headline already starts with it. */
		String line()
		{
			String l = label();
			return headline.startsWith(l) || headline.startsWith("Ready") || headline.startsWith("Cannot assess") ? headline : l + " — " + headline;
		}
	}

	private transient Map<String, Line> byName = Collections.emptyMap();

	@Data
	public static class Score
	{
		/** 0-100; null means there is nothing to check with yet (no data from the game). */
		private Integer percent;
		/** READY / NOT_READY / UNKNOWN. */
		private String verdict;
		private int critical;
		private int important;
		private int optimizations;
		private int unknown;
	}

	@Data
	public static class Line
	{
		/** Optional: carrying the item is not enough; it must be worn. */
		private Boolean equip;
		/** The English name, as in the bag. */
		private String name;
		private int need;
		/** EQUIPPED / INVENTORY / BANK / MISSING / UNKNOWN. */
		private String where;
		/** CRITICAL / IMPORTANT / OPTIMIZATION / OPTIONAL. */
		private String priority;
		/** NOW / SOON / IN_STEP. */
		private String timing;
		/** LOW / CRITICAL means the supply is low; absent means enough. */
		private String supply;
		/** What to do, briefly: "Take it from the bank", "Buy from Betty - 3 gp". */
		private String action;
		/** Desktop market estimate; optional for older snapshots. Never fetched on the game thread. */
		private String price;
		/** Units physically held as notes, requiring a bank action before use; absent in older clients. */
		private Integer unnote;
		/** Where the plan gets it: a click on the line points the arrow there (since 2.317.0); null when it has no place. */
		private NavTarget at;
		/** How many to hold for the rest of the training goal when the coins cover more than this trip (app 2.230+): the shopping card asks for that many. */
		private Integer stock;

		boolean lowSupply()
		{
			return "LOW".equals(supply) || "CRITICAL".equals(supply);
		}
	}

	/** A tile in the world. */
	@Data
	public static class Tile
	{
		private int x;
		private int y;
		private int plane;

		boolean valid()
		{
			return x > 0 && y > 0 && x < NavTarget.MAX_COORD && y < NavTarget.MAX_COORD && plane >= 0 && plane <= 3;
		}
	}

	/** A target for the arrow built from a label and a tile; null when it does not pass the arrow's own checks. */
	static NavTarget navTargetOf(String label, Tile tile, String stepId)
	{
		if (label == null || label.trim().isEmpty() || tile == null)
		{
			return null;
		}
		NavTarget n = new NavTarget();
		n.setLabel(label.length() > 60 ? label.substring(0, 59) + "…" : label);
		n.setX(tile.getX());
		n.setY(tile.getY());
		n.setPlane(tile.getPlane());
		n.setStepId(stepId);
		return n.prepare() == null ? n : null;
	}

	/**
	 * A stop worth making on the way ("Detour: Buy Orange dye at Aggie (+10 tiles, saves ~3 min)"): the text, where a click leads the arrow, what it costs in
	 * tiles, and what kind of stop it is (BUY, GET or WITHDRAW).
	 */
	@Data
	public static class ActiveDetour
	{
		private String text;
		private String label;
		private Tile targetTile;
		private int costTiles;
		private String actionType;

		boolean valid()
		{
			return text != null && !text.trim().isEmpty() && !ActiveTarget.tooLong(text) && label != null && !label.trim().isEmpty() && !ActiveTarget.tooLong(label)
				&& targetTile != null && targetTile.valid() && costTiles >= 0 && costTiles <= 100_000 && !ActiveTarget.tooLong(actionType);
		}

		/** The arrow target of the stop. */
		NavTarget navTarget(String stepId)
		{
			return navTargetOf(label, targetTile, stepId);
		}
	}

	/** Something in the bank the plan wants taken out. itemId 0 means the app did not know the id. */
	@Data
	public static class BankWithdrawal
	{
		private int itemId;
		private String itemName;
		private int quantity;

		boolean valid()
		{
			return itemId >= 0 && itemId <= NavTarget.MAX_ITEM_ID && itemName != null && !itemName.trim().isEmpty() && !ActiveTarget.tooLong(itemName) && quantity >= 1 && quantity <= ShoppingPlan.MAX_COUNT;
		}
	}

	/**
	 * The way to the step that is not walking: the kind, where it ends, what to interact with (an id when known, otherwise the name) and what to use from the
	 * bag. The plugin points at the first stop and frames the item; it activates nothing.
	 */
	@Data
	public static class RecommendedTransport
	{
		private String type;
		private String destination;
		private int interactionId;
		private String interactionName;
		private String item;
		private Tile tile;
		private String text;
		/** What to click in the open travel window (app 2.324.0+), see {@link Puzzle}; null for none. */
		private String window;
		private transient Puzzle puzzle;
		/** The short action for the HUD ("⚡ Use Chronicle → Champions' Guild"); an older app sends none and the text is used. */
		private String chip;
		/** "ready", "check" (what the app cannot see must be fine: charges, a cooldown) or "prepare" (a stop first). An older app sends none. */
		private String state;
		/** The line for the main card, without the marker ("Use Chronicle → Champions' Guild · saves ~37 s"). An older app sends none and the text is used. */
		private String summary;
		/** With "prepare": what is short and where to get it, in words. */
		private String prepare;
		/** What to buy for it and where (app 2.53+): listed in the shop and exchange windows. */
		private List<Buy> buy;

		static final int MAX_BUYS = 8;

		boolean valid()
		{
			return type != null && !type.isEmpty() && !ActiveTarget.tooLong(type) && destination != null && !ActiveTarget.tooLong(destination) && interactionId >= 0
				&& interactionId <= 1_000_000 && !ActiveTarget.tooLong(interactionName) && !ActiveTarget.tooLong(item) && (tile == null || tile.valid())
				&& text != null && !text.trim().isEmpty() && !ActiveTarget.tooLong(text) && !ActiveTarget.tooLong(chip)
				&& !ActiveTarget.tooLong(state) && !ActiveTarget.tooLong(summary) && !ActiveTarget.tooLong(prepare)
				&& (buy == null || buy.size() <= MAX_BUYS && buy.stream().allMatch(b -> b != null && b.valid()));
		}

		/** The purchases listed in this kind of window: the exchange's at the exchange, a shop's at the shop the arrow leads to. */
		List<String> buysFor(boolean exchange)
		{
			List<String> out = new java.util.ArrayList<>();
			if (buy == null || !needsPreparation())
			{
				return out;
			}
			for (Buy b : buy)
			{
				if (b.atExchange() == exchange)
				{
					out.add(b.getName() + (b.getQuantity() > 1 ? " ×" + b.getQuantity() : ""));
				}
			}
			return out;
		}

		/** The way is usable only after a stop (runes, a tablet, coins, an axe to get first): the tile is that stop, not the transport. */
		boolean needsPreparation()
		{
			return "prepare".equals(state);
		}

		/** The one line of the main card: the app's summary, otherwise the full text. */
		String cardText()
		{
			return summary != null && !summary.trim().isEmpty() ? summary.trim() : text;
		}

		/** The stop of a preparation in words ("Withdraw Law rune at Varrock West Bank"): the chip without its marker. */
		String stopLabel()
		{
			String c = chip == null ? "" : chip.replaceFirst("^⚡\\s*", "").trim();
			return c.isEmpty() ? destination : c;
		}

		/** What the HUD shows: the app's chip, otherwise a short form of the text. */
		String chipText()
		{
			if (chip != null && !chip.trim().isEmpty())
			{
				return chip.trim();
			}
			return "⚡ " + (text.length() > 56 ? text.substring(0, 55) + "…" : text);
		}

		/** A ferry, a charter ship, a one-time NPC teleport (Count Check) or a glider captain is a person to talk to; a canoe station, a fairy ring and a spirit tree are objects to click. */
		boolean interactsWithNpc()
		{
			return "ferry".equals(type) || "charter_ship".equals(type) || "npc_teleport".equals(type) || "glider".equals(type);
		}

		boolean interactsWithObject()
		{
			return "canoe".equals(type) || "fairy_ring".equals(type) || "spirit_tree".equals(type);
		}

		/** The arrow to the first stop, with the NPC or the object to interact with highlighted there. null when the app knew no stop. */
		NavTarget navTarget(String stepId)
		{
			// The tile is where the way starts (the dock, the station, the first ring), so the label names who or what is there and where it leads.
			if (needsPreparation())
			{
				// The arrow leads to the bank or the shop; who to talk to at the transport is not there.
				return navTargetOf(stopLabel(), tile, stepId);
			}
			boolean named = interactionName != null && !interactionName.isEmpty();
			NavTarget n = navTargetOf(named && (interactsWithNpc() || interactsWithObject()) ? interactionName + " → " + destination : destination, tile, stepId);
			if (n == null || !named)
			{
				return n;
			}
			if (interactsWithNpc())
			{
				n.setNpcNames(Collections.singletonList(interactionName));
			}
			else if (interactsWithObject())
			{
				n.setObjectNames(Collections.singletonList(interactionName));
			}
			return n.prepare() == null ? n : null;
		}
	}

	/** One purchase of a transport's preparation: what, how many, and the shop or the exchange. */
	@Data
	public static class Buy
	{
		private String name;
		private int quantity;
		private String where;

		boolean valid()
		{
			return name != null && !name.trim().isEmpty() && !ActiveTarget.tooLong(name) && quantity >= 1 && quantity <= ShoppingPlan.MAX_COUNT
				&& where != null && !ActiveTarget.tooLong(where);
		}

		boolean atExchange()
		{
			return where.toLowerCase(java.util.Locale.ROOT).contains("grand exchange");
		}
	}

	@Data
	public static class Recovery
	{
		private String title;
		private List<String> steps;
	}

	String prepare()
	{
		if (stepId == null || stepId.isEmpty() || stepId.length() > 32)
		{
			return "stepId of the plan is required";
		}
		if (score != null && (score.percent != null && (score.percent < 0 || score.percent > 100)
			|| score.critical < 0 || score.important < 0 || score.optimizations < 0 || score.unknown < 0
			|| (score.verdict != null && ActiveTarget.tooLong(score.verdict))))
		{
			return "invalid readiness estimate";
		}
		if (lines != null)
		{
			if (lines.size() > MAX_LINES)
			{
				return "plan too long";
			}
			Map<String, Line> index = new HashMap<>();
			for (Line l : lines)
			{
				if (l == null || l.name == null || l.name.isEmpty() || ActiveTarget.tooLong(l.name) || l.need < 0 || l.need > ShoppingPlan.MAX_COUNT
					|| ActiveTarget.tooLong(l.action) || ActiveTarget.tooLong(l.price) || (l.unnote != null && (l.unnote < 0 || l.unnote > l.need))
					|| (l.stock != null && (l.stock < 0 || l.stock > ShoppingPlan.MAX_COUNT)))
				{
					return "invalid plan row";
				}
				// A bad place costs the link, not the plan.
				l.at = l.at == null || l.at.isClear() || l.at.prepare() != null ? null : l.at;
				index.putIfAbsent(ActiveTarget.nameKey(l.name), l);
			}
			byName = index;
		}
		if (activeDetour != null && !activeDetour.valid())
		{
			return "invalid detour";
		}
		if (readiness != null && !readiness.valid())
		{
			// A verdict the plugin cannot read is left out; the plan itself still stands.
			readiness = null;
		}
		if (recommendedTransport != null)
		{
			recommendedTransport.puzzle = Puzzle.of(recommendedTransport.window);
		}
		if (recommendedTransport != null && !recommendedTransport.valid())
		{
			return "invalid transport";
		}
		if (bankWithdrawals != null && (bankWithdrawals.size() > MAX_WITHDRAWALS || bankWithdrawals.stream().anyMatch(w -> w == null || !w.valid())))
		{
			return "invalid bank withdrawals";
		}
		return textProblem(later, MAX_LATER, "don't take now");
	}

	private String textProblem(List<String> list, int max, String what)
	{
		if (list != null && (list.size() > max || list.stream().anyMatch(s -> s == null || s.isEmpty() || ActiveTarget.tooLong(s))))
		{
			return "invalid list: " + what;
		}
		if (recovery != null && (recovery.steps == null || recovery.steps.isEmpty() || recovery.steps.size() > MAX_RECOVERY
			|| recovery.steps.stream().anyMatch(s -> s == null || s.isEmpty() || ActiveTarget.tooLong(s))
			|| (recovery.title != null && ActiveTarget.tooLong(recovery.title))))
		{
			return "invalid recovery mode";
		}
		if (ActiveTarget.tooLong(weight) || ActiveTarget.tooLong(slots))
		{
			return "advice too long";
		}
		if (blockers != null && (blockers.size() > MAX_BLOCKERS || blockers.stream().anyMatch(s -> s == null || s.isEmpty() || ActiveTarget.tooLong(s))))
		{
			return "invalid blockers list";
		}
		return null;
	}

	/** A plan row by item name (with any case and a trailing count like "×5", as in the game list): null means there is none. */
	Line line(String itemName)
	{
		return itemName == null ? null : byName.get(ActiveTarget.nameKey(rawName(itemName)));
	}

	/** "Lobster ×5" → "Lobster". */
	static String rawName(String shown)
	{
		return shown.replaceAll("\\s*×\\s*\\d+\\s*$", "").trim();
	}

	/** The percentage for the list heading: below one hundred and known. */
	Integer pendingPercent()
	{
		return score != null && score.percent != null && score.percent < 100 ? score.percent : null;
	}

	/** A readiness verdict worth a line: anything but a plain "Ready". */
	boolean hasReadiness()
	{
		return readiness != null && readiness.worthSaying();
	}

	boolean hasDetour()
	{
		return activeDetour != null && activeDetour.valid();
	}

	/** The recommended way starts at a place (a dock, a station, a ring) and needs nothing first. */
	boolean ridesFromAPlace()
	{
		return hasTransport() && recommendedTransport.getTile() != null && !recommendedTransport.needsPreparation();
	}

	boolean hasTransport()
	{
		return recommendedTransport != null && recommendedTransport.valid();
	}

	boolean hasWithdrawals()
	{
		return bankWithdrawals != null && !bankWithdrawals.isEmpty();
	}

	/** Whether the plan wants this item taken out of the bank: by id when the app knew it, otherwise by name. */
	boolean withdrawsItem(int itemId, String nameKey)
	{
		if (bankWithdrawals == null)
		{
			return false;
		}
		for (BankWithdrawal w : bankWithdrawals)
		{
			if (w != null && ((itemId > 0 && w.getItemId() == itemId) || (nameKey != null && w.getItemName() != null && ActiveTarget.nameKey(w.getItemName()).equals(nameKey))))
			{
				return true;
			}
		}
		return false;
	}

	/** The item the recommended transport uses, by name key. */
	boolean usesTransportItem(String nameKey)
	{
		return hasTransport() && recommendedTransport.getItem() != null && ActiveTarget.nameKey(recommendedTransport.getItem()).equals(nameKey);
	}

	boolean hasRecovery()
	{
		return recovery != null && recovery.steps != null && !recovery.steps.isEmpty();
	}
}
