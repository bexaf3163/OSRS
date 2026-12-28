package com.osrspath.bridge;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import net.runelite.api.gameval.InterfaceID;
import net.runelite.api.widgets.Widget;

/** Which options of a conversation menu get a frame. Client thread, as the overlay that asks. */
@RequiredArgsConstructor
final class DialogMenu
{
	/** Options that end the talk or turn the page: they wait until no better answer is left. */
	private static final Pattern WAY_OUT = Pattern.compile("(ok |alright |no |thats all )?(thanks|thank you)( bye| for (the|your) \\w+)?|never ?mind.*|(ok )?(good ?)?bye.*"
		+ "|((sorry|ok|well) )?i(ll| will) (be (back|off|going)|get going).*|((sorry|ok|well) )?(id|i had) better (be|get|go)\\b.*|((sorry|ok|well) )?i (have to|must|should) (go|be (going|off)).*"
		+ "|none of the above|nothing.*|leave|exit|cancel|next|previous.*|more( options)?|go to skill menu \\d");
	private static final int[] TALK = {InterfaceID.CHATMENU, InterfaceID.CHAT_LEFT, InterfaceID.CHAT_RIGHT, InterfaceID.CHAT_BOTH,
		InterfaceID.MESSAGEBOX, InterfaceID.OBJECTBOX, InterfaceID.OBJECTBOX_DOUBLE};

	private final OsrsPathBridgePlugin plugin;
	/** What the player said in this conversation, as keys. */
	private final Set<String> said = new HashSet<>();

	/** The answers below were read for this step, these lines of its stage and this line (compared by identity). */
	private ActiveTarget target;
	List<TargetStages.StageLine> lines;
	private TargetStages.StageLine line;
	private List<Set<String>> answers = Collections.emptyList();

	private List<String> shown = Collections.emptyList();
	private Set<Integer> framed = Collections.emptySet();

	/** A dialogue line of the game, "Name|text". */
	void heard(String message)
	{
		int at = message.indexOf('|');
		String me = plugin.client.getLocalPlayer() == null ? null : plugin.client.getLocalPlayer().getName();
		if (at > 0 && me != null && ActiveTarget.nameKey(me).equals(ActiveTarget.nameKey(message.substring(0, at))))
		{
			said.add(ActiveTarget.dialogKey(message.substring(at + 1).replace("<br>", " ")));
			shown = Collections.emptyList();
		}
	}

	/** The talk is over when none of its windows is open. */
	void onGameTick()
	{
		if (said.isEmpty())
		{
			return;
		}
		for (int group : TALK)
		{
			if (plugin.client.getWidget(group, 0) != null)
			{
				return;
			}
		}
		said.clear();
		shown = Collections.emptyList();
	}

	/** The places of the options to frame in the open menu, whose first text is the title. */
	Set<Integer> framed(Widget[] options)
	{
		boolean same = read();
		same &= shown.size() == options.length;
		for (int i = 0; same && i < options.length; i++)
		{
			same = shown.get(i).equals(text(options[i]));
		}
		if (!same)
		{
			shown = new ArrayList<>();
			for (Widget o : options)
			{
				shown.add(text(o));
			}
			framed = framed(shown, answers, said);
		}
		return framed;
	}

	private static String text(Widget w)
	{
		return w == null || w.isHidden() || w.getText() == null ? "" : w.getText();
	}

	/** Reads the answers again when the player is at another line; false then. */
	private boolean read()
	{
		ActiveTarget t = plugin.target;
		TargetStages.Stage stage = PluginQuests.stageOf(t);
		List<TargetStages.StageLine> all = stage == null ? null : plugin.debug.currentLines(stage);
		TargetStages.StageLine now = all == null || all.isEmpty() ? null : all.get(Math.max(0, Math.min(plugin.quests.stageTracker.cursor(), all.size() - 1)));
		if (t == target && all == lines && now == line)
		{
			return true;
		}
		target = t;
		lines = all;
		line = now;
		answers = t == null ? Collections.emptyList() : answers(t, all, now);
		return false;
	}

	/** The answers of the line the player is at, first those the step names too, then those of the step and of every line of the stage. */
	static List<Set<String>> answers(ActiveTarget t, List<TargetStages.StageLine> lines, TargetStages.StageLine now)
	{
		Set<String> own = new HashSet<>(), all = new HashSet<>(t.getDialogSet());
		for (TargetStages.StageLine l : ActiveTarget.nonNull(lines))
		{
			all.addAll(ActiveTarget.dialogKeysOf(l.getT()));
		}
		if (now != null)
		{
			own.addAll(ActiveTarget.dialogKeysOf(now.getT()));
			// Legends' Quest hands its XP out in 4 menus of 3 skills.
			String skill = ActiveTarget.dialogKey(LampWindow.skill(now.getT()));
			if (!skill.isEmpty())
			{
				own.addAll(List.of(skill, "go to skill menu 1", "go to skill menu 2", "go to skill menu 3", "go to skill menu 4"));
			}
			for (String answer : now.getD() == null ? new String[0] : now.getD().split("\\|"))
			{
				String[] parts = answer.split("\\^");
				for (int i = 0; i < parts.length; i++)
				{
					parts[i] = ActiveTarget.dialogKey(parts[i]);
				}
				own.add(String.join("^", parts));
			}
		}
		Set<String> both = new HashSet<>(own);
		both.retainAll(all);
		return List.of(both, own, all);
	}

	/**
	 * The best answers of a menu: those of the line before those of the step, and what was not said yet before the ways out.
	 * "A^B" is an answer A that does not count in a menu with B.
	 */
	static Set<Integer> framed(List<String> texts, List<Set<String>> answers, Collection<String> said)
	{
		List<String> keys = new ArrayList<>();
		for (String t : texts)
		{
			keys.add(ActiveTarget.dialogKey(t));
		}
		for (int round = 0; round < 3; round++)
		{
			for (Set<String> known : answers)
			{
				Set<Integer> out = new HashSet<>();
				for (int i = 1; i < keys.size(); i++)
				{
					String key = keys.get(i);
					boolean wayOut = WAY_OUT.matcher(key).matches();
					if (!key.isEmpty() && (round == 2 || (round == 1 ? wayOut : !wayOut && !said.contains(key))) && counts(key, keys, known))
					{
						out.add(i);
					}
				}
				if (!out.isEmpty())
				{
					return out;
				}
			}
		}
		return Collections.emptySet();
	}

	private static boolean counts(String key, List<String> menu, Set<String> known)
	{
		if (known.contains(key))
		{
			return true;
		}
		for (String answer : known)
		{
			if (answer.startsWith(key + "^") && Collections.disjoint(menu, List.of(answer.substring(key.length() + 1).split("\\^"))))
			{
				return true;
			}
		}
		return false;
	}
}
