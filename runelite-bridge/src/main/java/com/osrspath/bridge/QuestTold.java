package com.osrspath.bridge;

import java.util.List;
import java.util.function.ToIntFunction;
import java.util.stream.Collectors;
import lombok.Data;

/** Words the game picks for each player (since 2.322.0), like the incantation of Demon Slayer: QuestTold in the app. */
@Data
class QuestTold
{
	/** The words of a quest line that the answer replaces. */
	private String say;
	/** Each value is a place in the list of words. */
	private List<QuestCount.Assigned> vars;
	/** An empty word is no answer yet. */
	private List<String> words;
	/** What the player says or clicks before the words are asked one by one as dialogue options; null when they are no options. */
	private String start;

	boolean bad()
	{
		return say == null || say.isEmpty() || QuestCount.Var.bad(vars) || words == null || words.isEmpty() || words.size() > QuestCount.MAX
			|| words.stream().anyMatch(w -> w == null || ActiveTarget.tooLong(w)) || (start != null && start.isEmpty());
	}

	/** The picked words in order; null while the game has not picked them: different words cannot all have one place. */
	List<String> picked(ToIntFunction<QuestCount.Var> read)
	{
		List<Integer> at = vars.stream().map(read::applyAsInt).collect(Collectors.toList());
		if ((at.size() > 1 && vars.get(0).getSaid() == null && at.stream().distinct().count() == 1) || at.stream().anyMatch(i -> i < 0 || i >= words.size() || words.get(i).isEmpty()))
		{
			return null;
		}
		return at.stream().map(words::get).collect(Collectors.toList());
	}
}
