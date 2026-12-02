---
title: "Fixed-Point Multiplication: Booth's Algorithm (Two's Complement One-Bit Multiplication) in C"
description: "A C implementation of Booth's two's complement one-bit multiplication: the sign bit participates, the last two multiplier bits (Yn, Yn+1) select +[X], +[-X], or no addition, and an arithmetic right shift produces the product in n+1 steps."
pubDatetime: 2019-11-07T10:32:56Z
tags:
  - C
  - Booth
draft: false
---
<figure>
  <img
    src="https://static.dengjiaaa.workers.dev/posts/hUfMXFuBkVvrbCp.webp"
    alt="A grayish-white landscape picture by the water"
  />
</figure>

Reference: https://blog.csdn.net/ZYZMZM_/article/details/89530121

## Fixed-Point Multiplication

In a computer, multiplication is implemented with repeated addition and right shifts. Depending on the machine-number representation, it can be divided into:

- Sign-magnitude one-bit multiplication
- Two's complement one-bit multiplication

The rules for sign-magnitude one-bit multiplication are simpler than those for two's complement one-bit multiplication. This article focuses on the two's complement one-bit multiplication (Booth) algorithm.

Two's complement addition and subtraction are simpler than their sign-magnitude counterparts, so general-purpose computers commonly store operands in two's complement. If the same arithmetic unit used two's complement for addition and subtraction but sign-magnitude for multiplication, it would need a representation conversion, which is inconvenient. Two's complement multiplication avoids that: both operands and the result use two's complement, and the sign bit participates in the algorithm.

## Booth Algorithm Analysis

Booth's algorithm is a signed multiplication algorithm that computes the product of two's complement values using addition and subtraction.

Let $[X]_{complement} = X_s.X_1X_2\cdots X_n$ and $[Y]_{complement} = Y_s.Y_1Y_2\cdots Y_n$. The rules are:

- **The sign bit participates**; operands are represented in **two's complement**.
- The **multiplicand** normally uses **two sign bits**; the **partial product** also uses **two sign bits** and starts at 0; the **multiplier** may use **one sign bit**.
- Append an extra bit $Y_{n+1}$ to the multiplier, initialized to 0.
- Choose the operation from the pair $(Y_n, Y_{n+1})$, as shown in the table below.
- Shifts follow the **arithmetic right-shift rule for two's complement**.
- Perform $n+1$ steps. The last step does **not** shift (there are $n+1$ additions and $n$ right shifts); it only performs the operation selected by $Y_n$ and $Y_{n+1}$.

<figure>
  <img
    src="https://static.dengjiaaa.workers.dev/posts/4ubaqsRgTZ3CMnE.webp"
  />
</figure>

Example:

<figure>
  <img
    src="https://static.dengjiaaa.workers.dev/posts/TR7xkhGHLfoVUdb.webp"
  />
</figure>

<figure>
  <img
    src="https://static.dengjiaaa.workers.dev/posts/dV2uTnHSG6NQeLq.webp"
  />
</figure>

## C Implementation of Booth's Algorithm

```c file=booth.c
#include <stdio.h>
#include <stdlib.h>

/* Two's complement of multiplicand x */
char xCom[20] = { 0 };

/* Two's complement of -x */
char mxCom[20] = { 0 };

/* Two's complement of multiplier y */
char yCom[20] = { 0 };

/* Multiplier y with an extra trailing 0 */
char multiNum[20] = { 0 };

/* Initial partial product */
char multiSrc[20] = { 0 };

/* String length */
int length(char* ch)
{
	int len = 0;
	while (*ch != NULL)
	{
		++len;
		++ch;
	}
	return len;
}

/* Copy a string */
char* copy(char* dest, const char* src)
{
	char* tmp = dest;
	while (*dest++ = *src++) {}
	return tmp;
}

/* Compare two strings */
int compare(const char* dest, const char* src)
{
	int tmp = 0;
	while (!(tmp = *dest - *src) && *dest && *src)
	{
		dest++;
		src++;
	}
	if (tmp > 0) { return 1; }
	else if (tmp < 0) { return -1; }
	else { return 0; }
}

/* Copy src[begin..end] into res */
char* intercept(char* src, char *res, int begin, int end)
{
	int i = begin;
	int j = 0;
	while (i <= end)
	{
		res[j] = src[i];
		++j;
		++i;
	}
	return res;
}

/* Arithmetic right shift */
void mRight(char* src)
{
	int len = length(src);
	int i = len - 1;

	/* Find the start of the fractional part */
	int num = 0;
	char* p = src;
	while (*p != '.')
	{
		++num;
		++p;
	}
	++num;

	/* Free the first fractional slot and shift the rest right */
	for (; i >= num; --i)
	{
		src[i + 1] = src[i];
	}
	++i;

	/* Fill the sign slot with 1 or 0 */
	if (src[0] == '1')
	{
		src[i] = '1';
	}
	else
	{
		src[i] = '0';
	}

}

/* Binary addition on fixed-point strings */
void Add(char* lhsstr, char *rhsstr, char *result)
{
	int lhsLen = length(lhsstr);
	int rhsLen = length(rhsstr);

	/* Pad the shorter operand with zeros so both have equal length */
	if (lhsLen < rhsLen)
	{
		int diff = rhsLen - lhsLen;
		int i = lhsLen;
		while (diff > 0)
		{
			lhsstr[i] = '0';
			--diff;
			++i;
		}
	}
	else if (lhsLen > rhsLen)
	{
		int diff = lhsLen - rhsLen;
		int i = rhsLen;
		while (diff > 0)
		{
			rhsstr[i] = '0';
			--diff;
			++i;
		}
	}

	/* Longest length */
	int i = lhsLen <= rhsLen ? rhsLen - 1 : lhsLen - 1;
	int j = i;

	/* Carry flag */
	int flag = 0;

	while (i >= 0)
	{
		/* Skip the decimal point */
		if (lhsstr[i] == '.')
		{
			result[i] = '.';
			--i;
			continue;
		}
		/* Skip the decimal point */
		if (rhsstr[j] == '.')
		{
			result[j] = '.';
			--j;
			continue;
		}

		int lhs = lhsstr[i] - '0';
		int rhs = rhsstr[j] - '0';

		int sum = lhs + rhs;

		if (flag == 1)
		{
			sum += 1;
			flag = 0;
		}
		/* Sum 2: carry out, store 0, set the carry flag */
		if (sum == 2)
		{
			flag = 1;
			sum = 0;
		}
		/* Sum 3: carry in and carry out, store 1, set the carry flag */
		else if (sum == 3)
		{
			flag = 1;
			sum = 1;
		}
		result[i] = sum + '0';
		--i;
		--j;
	}
}

/* Sign-magnitude to two's complement */
void calComplement(char *origin, char *recv)
{
	/* Negative flag */
	int isMinus = 0;
	if (origin[0] == '-')
	{
		isMinus = 1;
	}

	char* result = origin;

	/* Negative input: invert the bits and add one */
	if (isMinus)
	{
		/* -0.1101  -> 11.xxxx */
		*origin++ = '1';
		*origin++ = '1';

		/* Invert every fractional bit */
		while (*origin != NULL)
		{
			if (*origin == '1')
			{
				*origin = '0';
			}
			else if (*origin == '0')
			{
				*origin = '1';
			}
			++origin;
		}

		/* Add one: build 00.0001 with the same length */
		int len = length(result);
		char rhs[20] = { 0 };
		rhs[0] = '0';
		rhs[1] = '0';
		rhs[2] = '.';
		rhs[len - 1] = '1';
		for (int i = len - 2; i > 2; --i)
		{
			rhs[i] = '0';
		}

		Add(result, rhs, recv);
		return;
	}

	/* Positive input: add a leading 0 and keep the bits */
	int len = length(origin);
	for (int i = len - 1; i >= 0; --i)
	{
		origin[i + 1] = origin[i];
	}
	origin[0] = '0';
	copy(recv, origin);
}

/* Two's complement back to sign-magnitude */
void calOri(char* origin, char* recv)
{
	/* Negative flag */
	int isMinus = 0;
	if (origin[0] == '1')
	{
		isMinus = 1;
	}

	char* result = origin;

	/* The sign bit is 1 (negative) */
	if (isMinus)
	{
		/*
		multiRes : 11.01110001
		X * Y COM : 1.01110001
		X * Y : -0.10001111
		*/

		/*
		** 11.XXXXX --> -0.XXXXX (convert the multiRes
		** two's complement; 11 can represent -0, so replace it directly)
		*/
		*origin++ = '-';
		*origin++ = '0';

		/* Invert every bit */
		while (*origin != NULL)
		{
			if (*origin == '1')
			{
				*origin = '0';
			}
			else if (*origin == '0')
			{
				*origin = '1';
			}
			++origin;
		}

		/* Add one */
		int len = length(result);
		char rhs[20] = { 0 };
		rhs[0] = '0';
		rhs[1] = '0';
		rhs[2] = '.';
		rhs[len - 1] = '1';
		for (int i = len - 2; i > 2; --i)
		{
			rhs[i] = '0';
		}

		Add(result, rhs, recv);
		return;
	}

	/* Positive sign bit: both representations are the same */
	//copy(recv, origin);
	if (!isMinus) {
		int len = length(origin);
		int m = 0;
		for (; m < len - 1; ++m)
		{
			origin[m] = origin[m + 1];
		}
		origin[m] = '\0';
		copy(recv, origin);
	}
}

/* Core Booth algorithm */
void Calculate()
{
	int i = 0;
	char index[20] = { 0 };

	/* Copy the multiplier with its trailing 0 */
	copy(index, multiNum);

	/* Find the fractional start */
	int num = 0;
	while (index[i] != '.')
	{
		++num;
		++i;
	}

	/* Remove the decimal point for shift-based slicing */
	char res[20] = { 0 };
	int len = length(index);
	for (i = num; i < len - 1; ++i)
	{
		index[i] = index[i + 1];
	}
	index[i] = '\0';


	i = length(index) - 1;

	/* First-pass flag: the first pass uses the initial partial product */
	int first = 1;

	/* Partial product */
	char multiRes[20] = { 0 };

	while (i - 1 >= 0)
	{
		/* Slice from low to high; the two-bit window moves one bit each pass */
		intercept(index, res, i - 1, i);

		/* The first pass operates on the initial value */
		if (first)
		{
			first = 0;
			if (compare(res, "00") == 0)
			{
				/* 00: shift the initial value right */
				mRight(multiSrc);
			}
			else if (compare(res, "01") == 0)
			{
				/* 01: add [x] two's complement, then shift right */
				Add(multiSrc, xCom, multiRes);
				mRight(multiRes);
			}
			else if (compare(res, "10") == 0)
			{
				/* 10: add [-x] two's complement, then shift right */
				Add(multiSrc, mxCom, multiRes);
				mRight(multiRes);
			}
			else if (compare(res, "11") == 0)
			{
				/* Shift the initial value right */
				mRight(multiSrc);
			}
		}
		/* Later passes operate on the partial product */
		else
		{
			/* 00: shift the partial product right */
			if (compare(res, "00") == 0)
			{
				if (i - 1 > 0)
					mRight(multiRes);
			}
			else if (compare(res, "01") == 0)
			{
				/* 01: add [x] two's complement, then shift right */
				Add(multiRes, xCom, multiRes);
				if (i - 1 >0)
					mRight(multiRes);
			}
			else if (compare(res, "10") == 0)
			{
				/* 10: add [-x] two's complement, then shift right */
				Add(multiRes, mxCom, multiRes);
				if (i - 1 >0)
					mRight(multiRes);
			}
			else if (compare(res, "11") == 0)
			{
				/* Shift the partial product right */
				if (i - 1 >0)
					mRight(multiRes);
			}
		}
		--i;
	}

	/* Partial product result */
	printf("Partial product result : %s\n", multiRes);

	/* Keep a copy: the two's complement step mutates the buffer, but the sign-magnitude step needs the original */
	char Ori[20] = { 0 };
	copy(Ori, multiRes);

	/* Build the two's complement result from the partial product */
	if (1)
	{
		int mlen = length(multiRes);
		i = 0;
		for (; i < mlen - 1; i++)
		{
			multiRes[i] = multiRes[i + 1];
		}
		multiRes[i] = '\0';
	}
	printf("[X * Y] two's complement : %s\n", multiRes);

	/* Build the sign-magnitude result */
	char finalRes[20] = { 0 };

	calOri(Ori, finalRes);
	printf("X * Y : %s\n", finalRes);
	printf("-----------------------------------");
	printf("\n");
	printf("\n");

}

int main()
{
	while (1) {
		char inputx[20] = { 0 };
		char inputy[20] = { 0 };
		
		printf("==================== Two's Complement One-Bit Multiplication ====================\n");
		printf("******           Instructions           ******\n");
		printf("******  Enter a positive or negative number:  ******\n");
		printf("******  Start with '0' for a positive number;  ******\n");
		printf("******  Start with '-' for a negative number.  ******\n");
		printf("******  Enter 'w' or 'W' to restart.  ******\n");
		printf("******  Enter 'q' or 'Q' to quit.  ******\n");
		printf("======================================================\n");
		printf("Enter multiplicand X: ");
		scanf("%s", inputx);
		int flag = 0; // 1 = quit, 2 = restart
		if (compare(inputx, "q") == 0 || compare(inputx, "Q") == 0) {
			break;
		} // quit
		if (compare(inputx, "w") == 0 || compare(inputx, "W") == 0) {
			flag = 2;
			printf("\n\n");
			continue;
		} // restart
		for (int i = 0; i < length(inputx); i++) {
			if (inputx[0] == '0') {  // positive
				if (inputx[1] == '.') {
					while (inputx[i] != '0' && inputx[i] != '1' && i > 1) {
						printf("[ERROR] Input must be positive; check the digits after the decimal point.\n");
						printf("Enter multiplicand X again: ");
						scanf("%s", inputx);
						i = 0;
						if (compare(inputx, "q") == 0 || compare(inputx, "Q") == 0) {
							flag = 1;
							break;
						}
						if (compare(inputx, "w") == 0 || compare(inputx, "W") == 0) {
							flag = 2;
							printf("\n\n");
							break;
						}
					}
					if (flag == 1) {
						break;
					}
					if (flag == 2) {
						continue;
					}
				}
				while (inputx[1] != '.') {
					printf("[ERROR] Input must be positive; check the decimal point position.\n");
					printf("Enter multiplicand X again: ");
					scanf("%s", inputx);
					if (compare(inputx, "q") == 0 || compare(inputx, "Q") == 0) {
						flag = 1;
						break;
					}
					if (compare(inputx, "w") == 0 || compare(inputx, "W") == 0) {
						flag = 2;
						printf("\n\n");
						break;
					}
				}
				if (flag == 1) {
					break;
				}
				if (flag == 2) {
					continue;
				}
			}
			else if (inputx[0] == '-') {  // negative
				if (inputx[1] == '0') {
					if (inputx[2] == '.') {
						while (inputx[i] != '0' && inputx[i] != '1' && i > 2) {
							printf("[ERROR] Input must be negative; check the digits after the decimal point.\n");
							printf("Enter multiplicand X again: ");
							scanf("%s", inputx);
							i = 0;
							if (compare(inputx, "q") == 0 || compare(inputx, "Q") == 0) {
								flag = 1;
								break;
							}
							if (compare(inputx, "w") == 0 || compare(inputx, "W") == 0) {
								flag = 2;
								printf("\n\n");
								break;
							}
						}
						if (flag == 1) {
							break;
						}
						if (flag == 2) {
							continue;
						}
					}
					while (inputx[2] != '.') {
						printf("[ERROR] Input must be negative; check the decimal point position.\n");
						printf("Enter multiplicand X again: ");
						scanf("%s", inputx);
						if (compare(inputx, "q") == 0 || compare(inputx, "Q") == 0) {
							flag = 1;
							break;
						}
						if (compare(inputx, "w") == 0 || compare(inputx, "W") == 0) {
							flag = 2;
							printf("\n\n");
							break;
						}
					}
					if (flag == 1) {
						break;
					}
					if (flag == 2) {
						continue;
					}
				}
				while (inputx[1] != '0') {
					printf("[ERROR] Input must be negative with an absolute value < 1.\n");
					printf("Enter multiplicand X again: ");
					scanf("%s", inputx);
					if (compare(inputx, "q") == 0 || compare(inputx, "Q") == 0) {
						flag = 1;
						break;
					}
					if (compare(inputx, "w") == 0 || compare(inputx, "W") == 0) {
						flag = 2;
						printf("\n\n");
						break;
					}
				}
				if (flag == 1) {
					break;
				}
				if (flag == 2) {
					continue;
				}
			}
			else {  // other input
				while (inputx[0] != '-' && inputx[0] != '0') {
					printf("[ERROR] Enter a positive or negative number with an absolute value < 1.\n");
					printf("Enter multiplicand X again: ");
					scanf("%s", inputx);
					if (compare(inputx, "q") == 0 || compare(inputx, "Q") == 0) {
						flag = 1;
						break;
					}
					if (compare(inputx, "w") == 0 || compare(inputx, "W") == 0) {
						flag = 2;
						printf("\n\n");
						break;
					}
				}
			}
		}
		if (flag == 1) {
			break;
		}
		if (flag == 2) {
			continue;
		}

		printf("Enter multiplier Y: ");
		scanf("%s", inputy);
		if (compare(inputy, "q") == 0 || compare(inputy, "Q") == 0) {
			break;
		}
		if (compare(inputy, "w") == 0 || compare(inputy, "W") == 0) {
			flag = 2;
			printf("\n\n");
			continue;
		}
		for (int i = 0; i < length(inputy); i++) {
			if (inputy[0] == '0') {
				if (inputy[1] == '.') {
					while (inputy[i] != '0' && inputy[i] != '1' && i > 1) {
						printf("[ERROR] Input must be positive; check the digits after the decimal point.\n");
						printf("Enter multiplier Y again: ");
						scanf("%s", inputy);
						i = 0;
						if (compare(inputy, "q") == 0 || compare(inputy, "Q") == 0) {
							flag = 1;
							break;
						}
						if (compare(inputy, "w") == 0 || compare(inputy, "W") == 0) {
							flag = 2;
							printf("\n\n");
							break;
						}
					}
					if (flag == 1) {
						break;
					}
					if (flag == 2) {
						continue;
					}
				}
				while (inputy[1] != '.') {
					printf("[ERROR] Input must be positive; check the decimal point position.\n");
					printf("Enter multiplier Y again: ");
					scanf("%s", inputy);
					if (compare(inputy, "q") == 0 || compare(inputy, "Q") == 0) {
						flag = 1;
						break;
					}
					if (compare(inputy, "w") == 0 || compare(inputy, "W") == 0) {
						flag = 2;
						printf("\n\n");
						break;
					}
				}
				if (flag == 1) {
					break;
				}
				if (flag == 2) {
					continue;
				}
			}
			else if (inputy[0] == '-') {
				if (inputy[1] == '0') {
					if (inputy[2] == '.') {
						while (inputy[i] != '0' && inputy[i] != '1' && i > 2) {
							printf("[ERROR] Input must be negative; check the digits after the decimal point.\n");
							printf("Enter multiplier Y again: ");
							scanf("%s", inputy);
							i = 0;
							if (compare(inputy, "q") == 0 || compare(inputy, "Q") == 0) {
								flag = 1;
								break;
							}
							if (compare(inputy, "w") == 0 || compare(inputy, "W") == 0) {
								flag = 2;
								printf("\n\n");
								break;
							}
						}
						if (flag == 1) {
							break;
						}
						if (flag == 2) {
							continue;
						}
					}
					while (inputy[2] != '.') {
						printf("[ERROR] Input must be negative; check the decimal point position.\n");
						printf("Enter multiplier Y again: ");
						scanf("%s", inputy);
						if (compare(inputy, "q") == 0 || compare(inputy, "Q") == 0) {
							flag = 1;
							break;
						}
						if (compare(inputy, "w") == 0 || compare(inputy, "W") == 0) {
							flag = 2;
							printf("\n\n");
							break;
						}
					}
					if (flag == 1) {
						break;
					}
					if (flag == 2) {
						continue;
					}
				}
				while (inputy[1] != '0') {
					printf("[ERROR] Input must be negative with an absolute value < 1.\n");
					printf("Enter multiplier Y again: ");
					scanf("%s", inputy);
					if (compare(inputy, "q") == 0 || compare(inputy, "Q") == 0) {
						flag = 1;
						break;
					}
					if (compare(inputy, "w") == 0 || compare(inputy, "W") == 0) {
						flag = 2;
						printf("\n\n");
						break;
					}
				}
				if (flag == 1) {
					break;
				}
				if (flag == 2) {
					continue;
				}
			}
			else {
				while (inputy[0] != '-' && inputy[0] != '0') {
					printf("[ERROR] Enter a positive or negative number with an absolute value < 1.\n");
					printf("Enter multiplier Y again: ");
					scanf("%s", inputy);
				}
				if (compare(inputy, "q") == 0 || compare(inputy, "Q") == 0) {
					flag = 1;
					break;
				}
				if (compare(inputy, "w") == 0 || compare(inputy, "W") == 0) {
					flag = 2;
					printf("\n\n");
					break;
				}
			}
		}
		if (flag == 1) {
			break;
		}
		if (flag == 2) {
			continue;
		}

		char origin[20] = { 0 };

		// two's complement of x
		copy(origin, inputx);
		calComplement(origin, xCom);
		printf("-----------------------------------\n");
		printf("[X] two's complement : %s\n", xCom);

		// two's complement of -x
		copy(origin, inputx);
		int lenx = length(origin);
		/* If x is already negative, remove the minus sign to get -x */
		if (inputx[0] == '-')
		{
			int i = 0;
			for (; i < lenx - 1; ++i)
			{
				origin[i] = origin[i + 1];
			}
			origin[i] = '\0';
		}
		/* If x is positive, prepend a minus sign to get -x */
		else
		{
			for (int i = lenx - 1; i >= 0; --i)
			{
				origin[i + 1] = origin[i];
			}
			origin[0] = '-';
		}
		calComplement(origin, mxCom);
		printf("[-X] two's complement : %s\n", mxCom);

		// two's complement of y
		copy(origin, inputy);
		calComplement(origin, yCom);
		printf("[Y] two's complement : %s\n", yCom);

		// append a trailing 0 to multiplier y
		copy(origin, yCom);
		int leny = length(origin);
		int k = 0;
		for (; k < leny - 1; ++k)
		{
			origin[k] = origin[k + 1];
		}
		origin[k] = '0';
		origin[k + 1] = '\0';
		copy(multiNum, origin);
		printf("Multiplier Y with trailing 0 : %s\n", multiNum);


		// initial partial product
		multiSrc[0] = '0';
		multiSrc[1] = '0';
		multiSrc[2] = '.';
		int len = length(xCom) - 3;
		int i = 0;
		int j = 3;
		for (; i < len; ++i, ++j)
		{
			multiSrc[j] = '0';
		}
		printf("Initial partial product: %s\n\n", multiSrc);

		/* Booth algorithm */
		Calculate();
	}
	system("pause");
	return 0;
}
```
