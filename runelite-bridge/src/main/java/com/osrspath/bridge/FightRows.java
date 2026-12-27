package com.osrspath.bridge;

import com.osrspath.bridge.HudModel.Icon;
import com.osrspath.bridge.HudModel.Line;
import com.osrspath.bridge.HudModel.Tone;
import com.osrspath.bridge.TargetStages.Fight;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** The rows of a boss line: the app's kit for the fight, with what is worn and which prayer is on. */
final class FightRows
{
	private FightRows()
	{
	}

	/** prayers says which of the fights' prayers are on; one the game has no such name for is not in it. */
	static List<Line> rows(List<Fight> fights, ItemCounts carried, ItemCounts worn, Map<String, Boolean> prayers)
	{
		List<Line> out = new ArrayList<>();
		for (Fight f : ActiveTarget.nonNull(fights))
		{
			out.add(Line.small(Icon.TRAIN, f.getFoe() + (f.getAbout() == null ? "" : ": " + f.getAbout()), Tone.TEXT)
				.withHint("An estimate for one fight with your levels and this kit. Bring more food than it says."));
			if (f.getTip() != null)
			{
				// One row a sentence: a row is cut after 3 lines, and nobody hovers in a fight.
				for (String said : f.getTip().split("(?<=[.!]) (?=[A-Z])"))
				{
					out.add(Line.small(Icon.DOT, said, Tone.MUTED).withHint(f.getTip()));
				}
			}
			for (String item : ActiveTarget.nonNull(f.getWear()))
			{
				boolean on = worn.count(null, item) > 0;
				boolean with = on || carried.count(null, item) > 0;
				out.add(state("Equip " + item, on, on ? "worn" : with ? "in the bag" : "not with you", with ? Tone.CAUTION : Tone.DANGER,
					"The app's kit for this fight. The item is marked in your bag."));
			}
			if (f.getCast() != null)
			{
				out.add(Line.small(Icon.QUEST, "Cast " + f.getCast(), Tone.TEXT).withHint("The app's spell for this fight. It is marked in the open spellbook."));
			}
			for (String prayer : ActiveTarget.nonNull(f.getPray()))
			{
				Boolean on = prayers.get(prayer);
				out.add(on == null ? Line.small(Icon.DOT, "Use " + prayer, Tone.TEXT)
					: state("Use " + prayer, on, on ? "on" : "off", Tone.CAUTION, "The estimate counts on this prayer for the whole fight."));
			}
		}
		return out;
	}

	private static Line state(String text, boolean done, String right, Tone open, String hint)
	{
		return Line.small(done ? Icon.CHECK : Icon.UNKNOWN, text, done ? Tone.GOOD : open).withRight(right).withHint(hint);
	}
}
