import { useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { ChevronDown, ChevronRight, LayoutTemplate, Search } from "lucide-react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";
import { fonts } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { useLayoutGlide, useReduceMotion } from "@/lib/motion";
import { EmptyState, HomeHeader, ListPanel, SearchField } from "@/components/home";
import { ICON_STROKE, LIST_PANEL, SHEET, countLabel } from "@/phoneLayout";

type TemplateRow = { id: string; name: string; categories: Array<{ id: string; name: string; color: string | null }> };

const cacheKey = (userId: string) => `walkthrough.templates.${userId}`;

async function loadTemplates(): Promise<TemplateRow[]> {
  const { data: templates, error } = await supabase
    .from("templates")
    .select("id,name")
    .is("deleted_at", null)
    .order("name");
  if (error) throw error;
  const ids = (templates ?? []).map((t) => t.id);
  const { data: types, error: typesError } = ids.length
    ? await supabase
        .from("node_types")
        .select("id,name,color,template_id,sort_order")
        .in("template_id", ids)
        .is("walkthrough_id", null)
        .is("deleted_at", null)
        .order("sort_order")
    : { data: [], error: null };
  if (typesError) throw typesError;
  return (templates ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    categories: (types ?? [])
      .filter((c) => c.template_id === t.id)
      .map((c) => ({ id: c.id, name: c.name, color: c.color })),
  }));
}

/** Templates and their Categories, as on the desktop's Templates page. Read here, edited on the web. */
export function TemplatesTab({ userId, avatar, onAvatar }: { userId: string; avatar: string; onAvatar: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [rows, setRows] = useState<TemplateRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  // The offline line glides in and out instead of shoving the list.
  const reduceMotion = useReduceMotion();
  useLayoutGlide(offline ? "offline" : "", reduceMotion);

  async function refresh() {
    setLoading(true);
    try {
      const next = await loadTemplates();
      setRows(next);
      setOffline(false);
      await AsyncStorage.setItem(cacheKey(userId), JSON.stringify(next)).catch(() => {});
    } catch {
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void AsyncStorage.getItem(cacheKey(userId))
      .then((saved) => {
        if (saved) setRows((current) => current ?? (JSON.parse(saved) as TemplateRow[]));
      })
      .catch(() => {});
    void refresh();
  }, [userId]);

  // A Template shows when its name or one of its Categories matches.
  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rows ?? [];
    return (rows ?? []).filter((template) =>
      template.name.toLowerCase().includes(query)
      || template.categories.some((category) => category.name.toLowerCase().includes(query)));
  }, [rows, search]);

  return (
    <View style={styles.screen}>
      <HomeHeader
        title="Templates"
        count={rows ? countLabel(rows.length, "template") : undefined}
        avatar={avatar}
        onAvatar={onAvatar}
      >
        <SearchField value={search} onChangeText={setSearch} placeholder="Search templates" />
      </HomeHeader>
      <ListPanel>
        <ScrollView refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={colors.inkMuted} />}>
          <Text style={styles.lead}>
            {offline ? "Offline. Showing the last saved copy. " : ""}Edit Templates and Categories on the web. New nodes on this device use them.
          </Text>
          {rows && rows.length === 0 ? (
            <EmptyState Icon={LayoutTemplate} title="No templates yet" text="Make one on the web, and its Categories show here." />
          ) : rows && shown.length === 0 ? (
            <EmptyState Icon={Search} title={`No template matches “${search.trim()}”`} />
          ) : null}
          {/* Survey's template row: the name and one meta line. A tap shows its
              Categories here, since Templates are edited on the web. */}
          {shown.map((template) => {
            const expanded = open === template.id || Boolean(search.trim());
            const Chevron = expanded ? ChevronDown : ChevronRight;
            return (
              <View key={template.id}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  accessibilityLabel={`${template.name}, ${countLabel(template.categories.length, "category", "categories")}`}
                  onPress={() => setOpen(open === template.id ? null : template.id)}
                  style={({ pressed }) => [styles.templateRow, pressed && styles.pressed]}
                >
                  <View style={styles.templateText}>
                    <Text style={styles.templateName} numberOfLines={1}>
                      {template.name}
                    </Text>
                    <Text style={styles.meta}>{countLabel(template.categories.length, "category", "categories")}</Text>
                  </View>
                  <Chevron size={16} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
                </Pressable>
                {expanded ? template.categories.map((category) => (
                  <View key={category.id} style={styles.category}>
                    <View style={[styles.swatch, { borderColor: category.color ?? colors.inkMuted }]} />
                    <Text style={styles.categoryName} numberOfLines={1}>
                      {category.name}
                    </Text>
                  </View>
                )) : null}
              </View>
            );
          })}
        </ScrollView>
      </ListPanel>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.paperDeep },
  lead: { paddingHorizontal: 10, paddingVertical: 10, fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.inkMuted },
  // Survey's template row: 64px, the name in bold and one meta line, hairlines between.
  templateRow: {
    minHeight: LIST_PANEL.rowMinHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    borderTopWidth: 1,
    borderColor: colors.rule,
  },
  templateText: { flex: 1, minWidth: 0 },
  pressed: { backgroundColor: colors.pressed },
  templateName: { flexShrink: 1, fontFamily: fonts.bold, fontSize: LIST_PANEL.title, color: colors.ink },
  meta: { marginTop: 4, fontFamily: fonts.medium, fontSize: LIST_PANEL.meta, color: colors.inkMuted },
  category: {
    minHeight: SHEET.row,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 22,
    paddingRight: 10,
    borderTopWidth: 1,
    borderColor: colors.rule,
  },
  categoryName: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  swatch: { width: 14, height: 14, borderRadius: 7, borderWidth: 2.5, backgroundColor: colors.paper },
}));
