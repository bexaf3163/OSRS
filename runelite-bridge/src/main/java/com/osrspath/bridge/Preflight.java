package com.osrspath.bridge;

import java.util.Collections;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.List;
import lombok.Value;

/**
 * The item pre-flight guard for a quest stage step (the app's copy is src/domain/readiness/preflight.ts). While an item the step uses is not in the bag or worn, the
 * arrow does not lead to the step: it leads where the item is, the nearest bank if the bank snapshot holds it, else the place named in the data, else the
 * Grand Exchange after the current-session bank was checked. An unread bank first leads to a bank check before buying.
 * Unknown is not missing: no bag read yet blocks nothing.
 */
final class Preflight
{
	/** How close to the step's tile the red "Turn back!" chip shows: the player is about to use the item. */
	static final int CHIP_RADIUS = 40;
	static final int EXCHANGE_X = 3165;
	static final int EXCHANGE_Y = 3490;

	enum Via
	{
		BANK, CHECK_BANK, SOURCE, EXCHANGE
	}

	@Value
	static class Block
	{
		String item;
		int need;
		int have;
		Via via;
		/** Where the arrow turns; null if the target could not be built (the chip still shows). */
		NavTarget target;
		/** The tile of the step that is blocked: the chip shows only near it. */
		Integer stepX;
		Integer stepY;
		Integer stepPlane;

		String chip()
		{
			return chipText(item);
		}

		/**
		 * Why guidance is paused and what to do, for the guide plate: the reason and the corrective action in one line. It is what the red chip says on
		 * the HUD, in words that name the way (bank, the place, the exchange), so the plate and the arrow agree.
		 */
		String reason()
		{
			Integer h = Foods.heals(item);
			if (h != null)
			{
				h = ItemCounts.effectiveHeal(h);
			}
			if (h != null && need > 1)
			{
				// Food is counted by healing: say it in health, so 10 Cooked meat next to "10 Trout" is not a riddle.
				String food = "Guidance paused: bring food before entering — " + need * h + " health (" + need + " " + item
					+ " or food that heals as much); you carry at least " + have * h + ".";
				switch (via)
				{
					case BANK:
						return food + " " + (target == null ? "Take it from the bank first." : target.getLabel() + ".");
					case CHECK_BANK:
						return food + " Check your bank before buying more.";
					case SOURCE:
						return food + " Get it first, the arrow leads there.";
					default:
						return food + " Buy it at the Grand Exchange first.";
				}
			}
			String what = need > 1 ? need + " x " + item : item;
			switch (via)
			{
				case BANK:
					return "Guidance paused: " + what + " is missing from your bag. " + (h != null && target != null ? target.getLabel() + "." : "Take it from the bank first.");
				case CHECK_BANK:
					return "Guidance paused: " + what + " is missing from your bag. Your bank is not checked; check it before buying.";
				case SOURCE:
					return "Guidance paused: " + what + " is missing from your bag. Get it first, the arrow leads there.";
				default:
					return "Guidance paused: " + what + " is missing from your bag. Buy it at the Grand Exchange first.";
			}
		}

		/** A short key of what is missing: the stage line key must change with it, so the arrow is recomputed when the bag changes. */
		String key()
		{
			return item + ":" + via + (via == Via.BANK && target != null ? ":" + target.getLabel() : "");
		}

		/** The player is near the blocked step (or the step has no tile): the chip is for this moment. */
		boolean near(int x, int y, int plane)
		{
			return stepX == null || (plane == stepPlane && DangerRadar.distanceSq(x, y, stepX, stepY) <= CHIP_RADIUS * CHIP_RADIUS);
		}
	}

	private Preflight()
	{
	}

	static String chipText(String item)
	{
		return "⚠ Missing Item: " + item + " - Turn back!";
	}

	/**
	 * How many of the item the container holds: exactly by ID with one, else by name. Food counts by healing, in pieces of the named food: 10 Cooked meat
	 * (3 each) are 4 Trout (7 each). A food the table does not know counts as one piece of the named one, never more.
	 */
	static int count(ItemCounts items, TargetStages.Pre p)
	{
		Integer unit = Foods.heals(p.getItem());
		if (unit != null)
		{
			return Foods.count(items, p.getId(), p.getItem(), p.getAlt(), unit);
		}
		int n = items.exact(p.getId(), p.getItem());
		if (p.getAlt() != null)
		{
			for (String other : p.getAlt())
			{
				// A Rune pickaxe at Mining 10 is no pickaxe for the step: a tier the level cannot use is not counted.
				if (!ItemCounts.usable(other))
				{
					continue;
				}
				int k = items.exact(null, other);
				n += k;
			}
		}
		return n;
	}

	/**
	 * The first missing item of the line and where to get it; null means the line may go on. bagKnown is false before the inventory was read,
	 * bank is null while the bank was never seen.
	 */
	private static String foodBankInstruction(TargetStages.Pre p, ItemCounts carried, ItemCounts notes, ItemCounts bank)
	{
		Integer healing = Foods.heals(p.getItem());
		if (healing == null) return null;
		long health = (long) p.need() * ItemCounts.effectiveHeal(healing);
		health = Foods.reserve(carried, p.getId(), p.getItem(), p.getAlt(), healing, health, new LinkedHashMap<>(), Collections.emptyMap());
		Map<String, Integer> noted = new LinkedHashMap<>();
		if (notes != null) health = Foods.reserve(notes, p.getId(), p.getItem(), p.getAlt(), healing, health, noted, Collections.emptyMap());
		Map<String, Integer> banked = new LinkedHashMap<>();
		if (bank != null) health = Foods.reserve(bank, p.getId(), p.getItem(), p.getAlt(), healing, health, banked, Collections.emptyMap());
		if (health > 0) return null;
		boolean unnote = noted.values().stream().anyMatch(count -> count > 0);
		banked.forEach((name, count) -> noted.merge(name, count, Integer::sum));
		noted.entrySet().removeIf(entry -> entry.getValue() <= 0);
		String primary = ActiveTarget.nameKey(p.getItem());
		if (noted.isEmpty() || (!unnote && noted.keySet().stream().allMatch(primary::equals))) return null;
		Map<String, String> names = new LinkedHashMap<>();
		names.put(primary, p.getItem());
		if (p.getAlt() != null) for (String name : p.getAlt()) names.putIfAbsent(ActiveTarget.nameKey(name), name);
		List<String> pieces = new ArrayList<>();
		noted.forEach((name, count) -> pieces.add(count + " " + names.getOrDefault(name, name)));
		return (unnote ? "Withdraw or unnote " : "Take ") + String.join(", ", pieces) + " from the bank";
	}

	static Block check(String stepId, TargetStages.StageLine line, boolean bagKnown, ItemCounts carried, ItemCounts bank, int px, int py, int plane,
		List<TargetStages.Spot> banks)
	{
		return check(stepId, line, bagKnown, carried, ItemCounts.EMPTY, bank, px, py, plane, banks);
	}

	static Block check(String stepId, TargetStages.StageLine line, boolean bagKnown, ItemCounts carried, ItemCounts notes, ItemCounts bank, int px, int py, int plane,
		List<TargetStages.Spot> banks)
	{
		if (line == null || line.getPre() == null || line.getPre().isEmpty() || !bagKnown || carried == null)
		{
			return null;
		}
		for (TargetStages.Pre p : line.getPre())
		{
			int have = count(carried, p);
			if (have >= p.need())
			{
				continue;
			}
			Integer sx = line.hasPoint() ? line.getX() : null;
			Integer sy = line.hasPoint() ? line.getY() : null;
			Integer sp = line.hasPoint() ? line.getPlane() : null;
			String foodTake = foodBankInstruction(p, carried, notes, bank);
			if (count(ItemCounts.sum(carried, notes, bank), p) >= p.need())
			{
				TargetStages.Spot b = nearest(banks, px, py, plane);
				if (b != null)
				{
					return new Block(p.getItem(), p.need(), have, Via.BANK,
						target(stepId, foodTake == null ? "Take " + p.getItem() + " from the bank" : foodTake, b.getX(), b.getY(), b.getPlane(), null, null), sx, sy, sp);
				}
			}
			if (p.hasPlace())
			{
				String label = p.getT() == null || p.getT().isEmpty() ? "Get " + p.getItem() : p.getT();
				return new Block(p.getItem(), p.need(), have, Via.SOURCE,
					target(stepId, label, p.getAt().get(0), p.getAt().get(1), p.getAt().get(2), p.getOn(), p.getNpc()), sx, sy, sp);
			}
			if (bank == null)
			{
				TargetStages.Spot b = nearest(banks, px, py, plane);
				return new Block(p.getItem(), p.need(), have, Via.CHECK_BANK,
					b == null ? null : target(stepId, "Check your bank for " + p.getItem(), b.getX(), b.getY(), b.getPlane(), null, null), sx, sy, sp);
			}
			return new Block(p.getItem(), p.need(), have, Via.EXCHANGE,
				target(stepId, "Buy " + p.getItem() + " on the Grand Exchange", EXCHANGE_X, EXCHANGE_Y, 0, null, null), sx, sy, sp);
		}
		return null;
	}

	/** The stairs to a bank on another floor (Lumbridge Castle's top floor), as tiles of running per floor; the app's STAIRS_TILES_PER_FLOOR. */
	static final int STAIRS_TILES_PER_FLOOR = 15;

	/** This close to a quest place the player is at it. */
	private static final int PLACE_TILES = 20;

	/** The nearest bank, the stairs to one on another floor counted as the app's bankTiles does. */
	static TargetStages.Spot nearest(List<TargetStages.Spot> banks, int px, int py, int plane)
	{
		TargetStages.Spot best = null;
		double bestD = Double.MAX_VALUE;
		// Caves are drawn 6,400 tiles north: from there Edgeville was the nearest bank to everything.
		int[] up = Portals.above(px, py);
		// At a quest place the walk is known: Draynor Manor is nearer to Varrock's bank on the map, but its way leads to Draynor.
		int here = PLACE_TILES + 1;
		for (TargetStages.Spot b : banks == null ? Collections.<TargetStages.Spot>emptyList() : banks)
		{
			int[] near = b.nearTiles();
			for (int i = 0; i + 1 < near.length; i += 2)
			{
				int d = Math.max(Math.abs(near[i] - up[0]), Math.abs(near[i + 1] - up[1]));
				if (d < here)
				{
					here = d;
					best = b;
				}
			}
		}
		if (best != null)
		{
			return best;
		}
		for (TargetStages.Spot b : banks == null ? Collections.<TargetStages.Spot>emptyList() : banks)
		{
			int[] at = Navigation.layer(b.getY()) == Navigation.layer(py) ? new int[] {px, py} : up;
			double d = Math.sqrt(DangerRadar.distanceSq(at[0], at[1], b.getX(), b.getY())) + Math.abs(b.getPlane() - plane) * STAIRS_TILES_PER_FLOOR;
			if (d < bestD)
			{
				best = b;
				bestD = d;
			}
		}
		return best;
	}

	private static NavTarget target(String stepId, String label, int x, int y, int plane, List<String> objects, String npc)
	{
		String text = label.length() > 60 ? label.substring(0, 59) + "…" : label;
		NavTarget n = new NavTarget();
		n.setLabel(text);
		n.setX(x);
		n.setY(y);
		n.setPlane(plane);
		if (objects != null && !objects.isEmpty())
		{
			n.setObjectNames(objects);
		}
		if (npc != null && !npc.isEmpty())
		{
			n.setNpcNames(Collections.singletonList(npc));
		}
		n.setStepId(stepId);
		return n.prepare() == null ? n : null;
	}
}
