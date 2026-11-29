import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useApolloClient } from "@apollo/client/react";
import { useFocusEffect, useRouter } from "expo-router";
import { ThemedView } from "@/components/theme/ThemedView";
import { ThemedText } from "@/components/theme/ThemedText";
import ThemedButton from "@/components/theme/ThemedButton";
import SpeakButton from "@/components/SpeakButton";
import WordDetailSheet, { MyWord } from "@/components/words/WordDetailSheet";
import { StageDots, stageColor, stageStatus } from "@/components/words/wordStage";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { MyWordsDocument, MyWordsQuery, WordListFilter } from "@/graphql/gql-generated";
import { haptics } from "@/utils/haptics";

const PAGE_SIZE = 30;

type Counts = MyWordsQuery["myWords"]["counts"]

const FILTERS: { value: WordListFilter; label: string; count: keyof Counts }[] = [
  { value: "ALL", label: "All", count: "all" },
  { value: "LEARNING", label: "Learning", count: "learning" },
  { value: "REVIEW", label: "In review", count: "review" },
  { value: "MASTERED", label: "Mastered", count: "mastered" },
];

export default function WordsScreen() {
  const colors = useThemeColors();
  const client = useApolloClient();
  const router = useRouter();
  const [filter, setFilter] = useState<WordListFilter>("ALL");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<MyWord[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<MyWord | null>(null);
  // Answers to an older filter / search arrive late sometimes; only the latest request counts.
  const requestId = useRef(0);

  const load = useCallback(async (offset: number) => {
    const id = ++requestId.current;
    const result = await client.query({
      query: MyWordsDocument,
      variables: { filter, search: search || null, offset, limit: PAGE_SIZE },
      fetchPolicy: "network-only",
    });
    if (id !== requestId.current) return;
    if (result.error || !result.data) throw result.error ?? new Error("No data");

    const page = result.data.myWords;
    setItems(previous => offset === 0 ? page.items : [...previous, ...page.items]);
    setTotal(page.total);
    setCounts(page.counts);
    setStatus("ready");
  }, [client, filter, search]);

  const reload = useCallback(() => {
    load(0).catch(error => {
      console.error("Could not load words:", error);
      setStatus(current => current === "ready" ? current : "error");
    });
  }, [load]);

  // Debounced search.
  useEffect(() => {
    const timeout = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(timeout);
  }, [query]);

  // Again whenever the tab is shown (a session may have changed the words) or the filter changes.
  useFocusEffect(reload);

  async function refresh() {
    setRefreshing(true);
    try {
      await load(0);
    } catch (error) {
      console.error("Could not refresh words:", error);
    } finally {
      setRefreshing(false);
    }
  }

  async function loadMore() {
    if (loadingMore || status !== "ready" || items.length >= total) return;
    setLoadingMore(true);
    try {
      await load(items.length);
    } catch (error) {
      console.error("Could not load more words:", error);
    } finally {
      setLoadingMore(false);
    }
  }

  const noWordsYet = status === "ready" && counts?.all === 0 && !search;

  return (
    <ThemedView style={styles.screen}>
      <View style={styles.header}>
        <ThemedText type="title">Your words</ThemedText>
        <ThemedText colorKey="text_secondary">
          {counts ? `${counts.all} ${counts.all === 1 ? "word" : "words"} you've met so far.` : "Everything you've learned."}
        </ThemedText>
      </View>

      {!noWordsYet && (
        <>
          <View style={[styles.search, { backgroundColor: colors.background_blue_2 }]}>
            <Ionicons name="search" size={18} color={colors.text_secondary}/>
            <TextInput value={query} onChangeText={setQuery} placeholder="Search in English or Polish"
                       placeholderTextColor={colors.text_secondary} style={[styles.searchInput, { color: colors.text_primary }]}
                       autoCorrect={false} autoCapitalize="none" returnKeyType="search"/>
            {query.length > 0 && (
              <TouchableOpacity hitSlop={10} onPress={() => setQuery("")} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={18} color={colors.text_secondary}/>
              </TouchableOpacity>
            )}
          </View>

          <View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
              {FILTERS.map(option => {
                const active = option.value === filter;
                return (
                  <TouchableOpacity key={option.value} activeOpacity={0.7}
                                    onPress={() => {
                                      haptics.selection();
                                      setFilter(option.value);
                                    }}
                                    style={[styles.filter, { backgroundColor: active ? colors.accent_blue : colors.background_blue_2 }]}>
                    <ThemedText type="small" colorKey={active ? "background_blue_1" : "text_primary"} style={{ fontWeight: "600" }}>
                      {option.label}
                    </ThemedText>
                    {counts && (
                      <ThemedText type="small" colorKey={active ? "background_blue_2" : "text_secondary"}>
                        {counts[option.count]}
                      </ThemedText>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </>
      )}

      {status === "loading" ? (
        <ActivityIndicator color={colors.accent_blue} style={{ marginTop: 40 }}/>
      ) : status === "error" ? (
        <EmptyState icon="cloud-offline-outline" title="Could not load your words"
                    action={<ThemedButton size="medium" onPress={reload}>Try again</ThemedButton>}/>
      ) : noWordsYet ? (
        <EmptyState icon="book-outline" title="No words yet"
                    text="Words you meet in Learning Mode show up here, with when they come back for review."
                    action={
                      <ThemedButton size="medium" onPress={() => router.push("/(app)/modes/learning-mode-lobby")}>
                        <ThemedText colorKey="background_blue_1" style={{ fontWeight: "600" }}>Start learning</ThemedText>
                      </ThemedButton>
                    }/>
      ) : (
        <FlatList
          data={items}
          keyExtractor={item => String(item.word.id)}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.4}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.accent_blue}
                                          colors={[colors.accent_blue]} progressBackgroundColor={colors.background_blue_2}/>}
          ListEmptyComponent={
            <EmptyState icon="search-outline" title="Nothing found"
                        text={search ? `No words match "${search}".` : "No words in this group yet."}/>
          }
          ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.accent_blue} style={{ margin: 16 }}/> : undefined}
          renderItem={({ item }) => (
            <TouchableOpacity activeOpacity={0.7} onPress={() => setSelected(item)}
                              style={[styles.row, { backgroundColor: colors.background_blue_2 }]}>
              <SpeakButton text={item.word.word_en} size="small"/>
              <View style={{ flex: 1, gap: 1 }}>
                <ThemedText type="defaultSemiBold" numberOfLines={1}>{item.word.word_en}</ThemedText>
                <ThemedText type="small" colorKey="text_secondary" numberOfLines={1}>{item.word.word_pl}</ThemedText>
              </View>
              <View style={styles.rowRight}>
                <StageDots stage={item.stage}/>
                <ThemedText type="small" style={{ color: stageColor(item.stage, colors), fontSize: 12 }}>
                  {stageStatus(item.stage, item.nextReviewAt)}
                </ThemedText>
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      <WordDetailSheet item={selected} onClose={() => setSelected(null)}/>
    </ThemedView>
  );
}

function EmptyState({ icon, title, text, action }: {
  icon: keyof typeof Ionicons.glyphMap
  title: string
  text?: string
  action?: ReactNode
}) {
  const colors = useThemeColors();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.background_blue_2 }]}>
        <Ionicons name={icon} size={34} color={colors.accent_blue}/>
      </View>
      <ThemedText type="subtitle">{title}</ThemedText>
      {text && <ThemedText colorKey="text_secondary" style={{ textAlign: "center" }}>{text}</ThemedText>}
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 10, gap: 14 },
  header: { gap: 2 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    borderRadius: 18,
    height: 50,
  },
  searchInput: { flex: 1, fontSize: 16, height: "100%" },
  filters: { gap: 8 },
  filter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
  },
  list: { gap: 8, paddingBottom: 110 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 18,
  },
  rowRight: { alignItems: "flex-end", gap: 5 },
  empty: { alignItems: "center", gap: 12, marginTop: 50, paddingHorizontal: 30 },
  emptyIcon: { width: 72, height: 72, borderRadius: 24, alignItems: "center", justifyContent: "center", marginBottom: 4 },
});
