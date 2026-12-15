import type { Problem } from './model'
import { LIMIT } from './model'

// Public LeetCode title, number, difficulty, and URL metadata only.
// See docs/catalog.md for the source and maintenance procedure.
const entries: readonly (readonly [number, string, keyof typeof LIMIT, string])[] = [
  [1,'Two Sum','Easy','two-sum'],
  [2,'Add Two Numbers','Medium','add-two-numbers'],
  [3,'Longest Substring Without Repeating Characters','Medium','longest-substring-without-repeating-characters'],
  [4,'Median of Two Sorted Arrays','Hard','median-of-two-sorted-arrays'],
  [5,'Longest Palindromic Substring','Medium','longest-palindromic-substring'],
  [11,'Container With Most Water','Medium','container-with-most-water'],
  [15,'3Sum','Medium','3sum'],
  [19,'Remove Nth Node From End of List','Medium','remove-nth-node-from-end-of-list'],
  [20,'Valid Parentheses','Easy','valid-parentheses'],
  [21,'Merge Two Sorted Lists','Easy','merge-two-sorted-lists'],
  [22,'Generate Parentheses','Medium','generate-parentheses'],
  [23,'Merge k Sorted Lists','Hard','merge-k-sorted-lists'],
  [33,'Search in Rotated Sorted Array','Medium','search-in-rotated-sorted-array'],
  [34,'Find First and Last Position of Element in Sorted Array','Medium','find-first-and-last-position-of-element-in-sorted-array'],
  [36,'Valid Sudoku','Medium','valid-sudoku'],
  [39,'Combination Sum','Medium','combination-sum'],
  [42,'Trapping Rain Water','Hard','trapping-rain-water'],
  [46,'Permutations','Medium','permutations'],
  [48,'Rotate Image','Medium','rotate-image'],
  [49,'Group Anagrams','Medium','group-anagrams'],
  [53,'Maximum Subarray','Medium','maximum-subarray'],
  [54,'Spiral Matrix','Medium','spiral-matrix'],
  [55,'Jump Game','Medium','jump-game'],
  [56,'Merge Intervals','Medium','merge-intervals'],
  [57,'Insert Interval','Medium','insert-interval'],
  [70,'Climbing Stairs','Easy','climbing-stairs'],
  [72,'Edit Distance','Medium','edit-distance'],
  [73,'Set Matrix Zeroes','Medium','set-matrix-zeroes'],
  [74,'Search a 2D Matrix','Medium','search-a-2d-matrix'],
  [75,'Sort Colors','Medium','sort-colors'],
  [76,'Minimum Window Substring','Hard','minimum-window-substring'],
  [78,'Subsets','Medium','subsets'],
  [79,'Word Search','Medium','word-search'],
  [84,'Largest Rectangle in Histogram','Hard','largest-rectangle-in-histogram'],
  [86,'Partition List','Medium','partition-list'],
  [98,'Validate Binary Search Tree','Medium','validate-binary-search-tree'],
  [102,'Binary Tree Level Order Traversal','Medium','binary-tree-level-order-traversal'],
  [104,'Maximum Depth of Binary Tree','Easy','maximum-depth-of-binary-tree'],
  [121,'Best Time to Buy and Sell Stock','Easy','best-time-to-buy-and-sell-stock'],
  [124,'Binary Tree Maximum Path Sum','Hard','binary-tree-maximum-path-sum'],
  [125,'Valid Palindrome','Easy','valid-palindrome'],
  [128,'Longest Consecutive Sequence','Medium','longest-consecutive-sequence'],
  [133,'Clone Graph','Medium','clone-graph'],
  [139,'Word Break','Medium','word-break'],
  [141,'Linked List Cycle','Easy','linked-list-cycle'],
  [143,'Reorder List','Medium','reorder-list'],
  [146,'LRU Cache','Medium','lru-cache'],
  [150,'Evaluate Reverse Polish Notation','Medium','evaluate-reverse-polish-notation'],
  [153,'Find Minimum in Rotated Sorted Array','Medium','find-minimum-in-rotated-sorted-array'],
  [155,'Min Stack','Medium','min-stack'],
  [190,'Reverse Bits','Easy','reverse-bits'],
  [191,'Number of 1 Bits','Easy','number-of-1-bits'],
  [198,'House Robber','Medium','house-robber'],
  [200,'Number of Islands','Medium','number-of-islands'],
  [206,'Reverse Linked List','Easy','reverse-linked-list'],
  [207,'Course Schedule','Medium','course-schedule'],
  [208,'Implement Trie (Prefix Tree)','Medium','implement-trie-prefix-tree'],
  [209,'Minimum Size Subarray Sum','Medium','minimum-size-subarray-sum'],
  [210,'Course Schedule II','Medium','course-schedule-ii'],
  [211,'Design Add and Search Words Data Structure','Medium','design-add-and-search-words-data-structure'],
  [212,'Word Search II','Hard','word-search-ii'],
  [215,'Kth Largest Element in an Array','Medium','kth-largest-element-in-an-array'],
  [217,'Contains Duplicate','Easy','contains-duplicate'],
  [226,'Invert Binary Tree','Easy','invert-binary-tree'],
  [238,'Product of Array Except Self','Medium','product-of-array-except-self'],
  [239,'Sliding Window Maximum','Hard','sliding-window-maximum'],
  [242,'Valid Anagram','Easy','valid-anagram'],
  [295,'Find Median from Data Stream','Hard','find-median-from-data-stream'],
  [300,'Longest Increasing Subsequence','Medium','longest-increasing-subsequence'],
  [322,'Coin Change','Medium','coin-change'],
  [347,'Top K Frequent Elements','Medium','top-k-frequent-elements'],
  [394,'Decode String','Medium','decode-string'],
  [416,'Partition Equal Subset Sum','Medium','partition-equal-subset-sum'],
  [417,'Pacific Atlantic Water Flow','Medium','pacific-atlantic-water-flow'],
  [424,'Longest Repeating Character Replacement','Medium','longest-repeating-character-replacement'],
  [435,'Non-overlapping Intervals','Medium','non-overlapping-intervals'],
  [560,'Subarray Sum Equals K','Medium','subarray-sum-equals-k'],
  [572,'Subtree of Another Tree','Easy','subtree-of-another-tree'],
  [704,'Binary Search','Easy','binary-search'],
  [739,'Daily Temperatures','Medium','daily-temperatures'],
  [875,'Koko Eating Bananas','Medium','koko-eating-bananas'],
  [905,'Sort Array By Parity','Easy','sort-array-by-parity'],
  [973,'K Closest Points to Origin','Medium','k-closest-points-to-origin'],
  [994,'Rotting Oranges','Medium','rotting-oranges'],
  [1143,'Longest Common Subsequence','Medium','longest-common-subsequence'],
  [2352,'Equal Row and Column Pairs','Medium','equal-row-and-column-pairs'],
]
export const starterCatalog: Problem[] = entries.map(([number, name, difficulty, slug]) => ({ number, name, difficulty, slug }))
export function combinedCatalog(extra: Problem[]) {
  return [...new Map([...starterCatalog, ...extra].map(problem => [problem.number, problem])).values()]
}
export function parseCatalog(input: unknown): Problem[] {
  if (!Array.isArray(input) || !input.length || input.length > 5000) throw new Error('Import a JSON array of 1–5,000 catalog records.')
  const ids = new Set<number>()
  const slugs = new Set<string>()
  return input.map((entry: Problem) => {
    if (!entry || !Number.isSafeInteger(entry.number) || entry.number <= 0 ||
      typeof entry.name !== 'string' || !entry.name.trim() || entry.name.length > 180 ||
      !Object.hasOwn(LIMIT, entry.difficulty) || typeof entry.slug !== 'string' ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.slug) || ids.has(entry.number) || slugs.has(entry.slug)) {
      throw new Error('Catalog entries require a unique number and official slug, title, and Easy, Medium or Hard difficulty.')
    }
    ids.add(entry.number)
    slugs.add(entry.slug)
    return { number: entry.number, name: entry.name.trim(), difficulty: entry.difficulty, slug: entry.slug }
  })
}
export function searchCatalog(catalog: Problem[], title: string) {
  const query = title.trim().toLowerCase()
  if (!query) return []
  return catalog.filter(problem => problem.name.toLowerCase().includes(query))
    .sort((a, b) => Number(b.name.toLowerCase().startsWith(query)) - Number(a.name.toLowerCase().startsWith(query)) || a.number - b.number)
    .slice(0, 12)
}
