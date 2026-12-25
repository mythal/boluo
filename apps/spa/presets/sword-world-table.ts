/*
 * The numbers come from BCDice (https://github.com/bcdice/BCDice), under this license:
 *
 * BSD 3-Clause License
 *
 * Copyright (c) 2011, Faceless and たいたい竹流
 * All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 *
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the documentation
 *    and/or other materials provided with the distribution.
 *
 * 3. Neither the name of the copyright holder nor the names of its
 *    contributors may be used to endorse or promote products derived from
 *    this software without specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
 * AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */

/** The wording that the guidelines for derivative works ask for: https://fujimi-trpg-online.jp/info/entry-2587.html */
export const SWORD_WORLD_NOTICE = [
  '本作は、「グループＳＮＥ」及び「株式会社ＫＡＤＯＫＡＷＡ」が権利を有する『ソード・ワールド2.0／2.5』の、二次創作です。',
  '(C)GroupSNE (C)KADOKAWA',
];

/** One row for each power from 0 to 100. The columns are for rolls of 3 to 12. */
export const SWORD_WORLD_POWER_TABLE = `
0 0 0 1 2 2 3 3 4 4
0 0 0 1 2 3 3 3 4 4
0 0 0 1 2 3 4 4 4 4
0 0 1 1 2 3 4 4 4 5
0 0 1 2 2 3 4 4 5 5
0 1 1 2 2 3 4 5 5 5
0 1 1 2 3 3 4 5 5 5
0 1 1 2 3 4 4 5 5 6
0 1 2 2 3 4 4 5 6 6
0 1 2 3 3 4 4 5 6 7
1 1 2 3 3 4 5 5 6 7
1 2 2 3 3 4 5 6 6 7
1 2 2 3 4 4 5 6 6 7
1 2 3 3 4 4 5 6 7 7
1 2 3 4 4 4 5 6 7 8
1 2 3 4 4 5 5 6 7 8
1 2 3 4 4 5 6 7 7 8
1 2 3 4 5 5 6 7 7 8
1 2 3 4 5 6 6 7 7 8
1 2 3 4 5 6 7 7 8 9
1 2 3 4 5 6 7 8 9 10
1 2 3 4 6 6 7 8 9 10
1 2 3 5 6 6 7 8 9 10
2 2 3 5 6 7 7 8 9 10
2 3 4 5 6 7 7 8 9 10
2 3 4 5 6 7 8 8 9 10
2 3 4 5 6 8 8 9 9 10
2 3 4 6 6 8 8 9 9 10
2 3 4 6 6 8 9 9 10 10
2 3 4 6 7 8 9 9 10 10
2 4 4 6 7 8 9 10 10 10
2 4 5 6 7 8 9 10 10 11
3 4 5 6 7 8 10 10 10 11
3 4 5 6 8 8 10 10 10 11
3 4 5 6 8 9 10 10 11 11
3 4 5 7 8 9 10 10 11 12
3 5 5 7 8 9 10 11 11 12
3 5 6 7 8 9 10 11 12 12
3 5 6 7 8 10 10 11 12 13
4 5 6 7 8 10 11 11 12 13
4 5 6 7 9 10 11 11 12 13
4 6 6 7 9 10 11 12 12 13
4 6 7 7 9 10 11 12 13 13
4 6 7 8 9 10 11 12 13 14
4 6 7 8 10 10 11 12 13 14
4 6 7 9 10 10 11 12 13 14
4 6 7 9 10 10 12 13 13 14
4 6 7 9 10 11 12 13 13 15
4 6 7 9 10 12 12 13 13 15
4 6 7 10 10 12 12 13 14 15
4 6 8 10 10 12 12 13 15 15
5 7 8 10 10 12 12 13 15 15
5 7 8 10 11 12 12 13 15 15
5 7 9 10 11 12 12 14 15 15
5 7 9 10 11 12 13 14 15 16
5 7 10 10 11 12 13 14 16 16
5 8 10 10 11 12 13 15 16 16
5 8 10 11 11 12 13 15 16 17
5 8 10 11 12 12 13 15 16 17
5 9 10 11 12 12 14 15 16 17
5 9 10 11 12 13 14 15 16 18
5 9 10 11 12 13 14 16 17 18
5 9 10 11 13 13 14 16 17 18
5 9 10 11 13 13 15 17 17 18
5 9 10 11 13 14 15 17 17 18
5 9 10 12 13 14 15 17 18 18
5 9 10 12 13 15 15 17 18 19
5 9 10 12 13 15 16 17 19 19
5 9 10 12 14 15 16 17 19 19
5 9 10 12 14 16 16 17 19 19
5 9 10 12 14 16 17 18 19 19
5 9 10 13 14 16 17 18 19 20
5 9 10 13 15 16 17 18 19 20
5 9 10 13 15 16 17 19 20 21
6 9 10 13 15 16 18 19 20 21
6 9 10 13 16 16 18 19 20 21
6 9 10 13 16 17 18 19 20 21
6 9 10 13 16 17 18 20 21 22
6 9 10 13 16 17 19 20 22 23
6 9 10 13 16 18 19 20 22 23
6 9 10 13 16 18 20 21 22 23
6 9 10 13 17 18 20 21 22 23
6 9 10 14 17 18 20 21 22 24
6 9 11 14 17 18 20 21 23 24
6 9 11 14 17 19 20 21 23 24
6 9 11 14 17 19 21 22 23 24
7 10 11 14 17 19 21 22 23 25
7 10 12 14 17 19 21 22 24 25
7 10 12 14 18 19 21 22 24 25
7 10 12 15 18 19 21 22 24 26
7 10 12 15 18 19 21 23 25 26
7 11 13 15 18 19 21 23 25 26
7 11 13 15 18 20 21 23 25 27
8 11 13 15 18 20 22 23 25 27
8 11 13 16 18 20 22 23 25 28
8 11 14 16 18 20 22 23 26 28
8 11 14 16 19 20 22 23 26 28
8 12 14 16 19 20 22 24 26 28
8 12 15 16 19 20 22 24 27 28
8 12 15 17 19 20 22 24 27 29
8 12 15 18 19 20 22 24 27 30
`.trim();
