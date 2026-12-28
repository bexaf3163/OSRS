package com.osrspath.bridge;

import java.util.List;
import java.util.function.ToIntFunction;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.Data;
import lombok.EqualsAndHashCode;

/** What a quest still takes of an item handed in by portions, by the game's own count (since 2.318.0): QuestCount in the app. */
@Data
class QuestCount
{
	static final int MAX = 16;

	/** A value the game keeps for a quest: a variable, or the number an NPC last said after these words ("I still need 15 more."). */
	@Data
	static class Var
	{
		private Integer varp;
		private Integer varbit;
		private String said;

		static boolean bad(List<? extends Var> vars)
		{
			return vars == null || vars.isEmpty() || vars.size() > MAX || vars.stream().anyMatch(v -> v == null || v.bad());
		}

		private static boolean outside(Integer id)
		{
			return id != null && (id < 0 || id > 100_000);
		}

		/** The config key of the last number heard after the words. */
		String key()
		{
			return "said." + said.replaceAll("[^A-Za-z]+", "_");
		}

		/** The number that follows the words in a dialogue line; null without one. A line break may take the space's place. */
		Integer heard(String line)
		{
			Matcher m = Pattern.compile(Pattern.quote(said) + "\\D{0,3}([0-9]{1,6})").matcher(line);
			return m.find() ? Integer.valueOf(m.group(1)) : null;
		}

		boolean bad()
		{
			return (varp == null && varbit == null && said == null) || outside(varp) || outside(varbit) || (said != null && (said.isEmpty() || ActiveTarget.tooLong(said)));
		}
	}

	/** A value of the app's decision, which may also be a job assigned by name (since 2.321.0). */
	@Data
	@EqualsAndHashCode(callSuper = true)
	static class Assigned extends Var
	{
		/** A name follows the words instead of a number: its place in this list, counted from 1. Names may be patterns, which also see the words before (since 2.323.0). */
		private List<String> names;
		/** After these words nothing is assigned any more: 0. */
		private String until;

		@Override
		Integer heard(String line)
		{
			if (names == null)
			{
				return super.heard(line);
			}
			Matcher after = Pattern.compile(Pattern.quote(getSaid()), Pattern.CASE_INSENSITIVE).matcher(line);
			while (after.find())
			{
				for (int i = 0; i < names.size(); i++)
				{
					if (Pattern.compile(names.get(i)).matcher(line).region(after.end(), line.length()).useTransparentBounds(true).lookingAt())
					{
						return i + 1;
					}
				}
			}
			return until != null && line.contains(until) ? 0 : null;
		}

		/** The 4 letters of one code are 4 values after the same words. */
		@Override
		String key()
		{
			return names == null ? super.key() : super.key() + names.hashCode();
		}

		@Override
		boolean bad()
		{
			return super.bad() || ActiveTarget.nonNull(names).size() > MAX || ActiveTarget.nonNull(names).stream().anyMatch(n -> n == null || n.isEmpty());
		}
	}

	/** The item, as ActiveTarget.nameKey has it. */
	private String item;
	/** The most it takes; null for the same as from. */
	private Integer of;
	private int from;
	private List<Var> vars;
	/** The words of the lines whose number goes down: "50 unnoted"; null when no line has one. */
	private List<String> say;

	boolean bad()
	{
		return item == null || item.isEmpty() || ActiveTarget.tooLong(item) || Var.bad(vars) || ActiveTarget.nonNull(say).size() > MAX || ActiveTarget.nonNull(say).stream().anyMatch(w -> w == null || !w.matches("[0-9]{1,6} .{1,80}"));
	}

	int left(ToIntFunction<Var> read)
	{
		int most = of == null ? from : of, first = read.applyAsInt(vars.get(0));
		int left = vars.get(0).said != null ? (first < 0 ? from : first) : from - vars.stream().mapToInt(read).sum();
		return Math.max(0, Math.min(most, left));
	}

	/** More than a bag holds is handed in over equal trips: 25 and 25 of the 50 essence for Drezel. */
	static int trip(int due)
	{
		int trips = Math.max(1, (due + 26) / 27);
		return (due + trips - 1) / trips;
	}

	/** The line with the number still due: "Bring Drezel 50 unnoted essence" reads "22 unnoted" when 22 are left. */
	String text(String line, int left)
	{
		for (String words : line == null ? List.<String>of() : ActiveTarget.nonNull(say))
		{
			int space = words.indexOf(' '), due = Integer.parseInt(words.substring(0, space)) - (of == null ? from : of) + left;
			line = line.replace(words, Math.max(0, due) + words.substring(space));
		}
		return line;
	}
}
